use serde::{Deserialize, Serialize};
use tauri::{AppHandle, State};

use crate::db::{artwork as artwork_queries, games as game_queries};
use crate::error::{AppError, AppResult};
use crate::services::metadata_queue::{self, MetadataContext, MetadataQueue};
use crate::services::secrets;
use crate::services::steamgriddb::{self, ArtworkKind, Sgdb, SgdbGame};
use crate::AppState;

fn lock_db(
    state: &AppState,
) -> AppResult<std::sync::MutexGuard<'_, crate::db::Db>> {
    state
        .db
        .lock()
        .map_err(|_| AppError::internal("database lock is poisoned"))
}

fn require_key(state: &AppState) -> AppResult<String> {
    let db = lock_db(state)?;
    secrets::load(&db.conn)
        .ok_or_else(|| AppError::invalid("Add a SteamGridDB key in Settings first"))
}

fn context(app: AppHandle, state: &AppState) -> MetadataContext {
    MetadataContext {
        app,
        db: state.db.clone(),
        http: state.http.clone(),
        data_dir: state.data_dir.clone(),
    }
}

#[tauri::command]
pub async fn sgdb_search(state: State<'_, AppState>, query: String) -> AppResult<Vec<SgdbGame>> {
    let key = require_key(&state)?;
    let sgdb = Sgdb::new(state.http.clone(), key);
    sgdb.search_with_thumbs(&query, 5).await
}

#[tauri::command]
pub async fn refresh_metadata(
    app: AppHandle,
    state: State<'_, AppState>,
    queue: State<'_, MetadataQueue>,
    id: String,
) -> AppResult<()> {
    queue.enqueue(context(app, &state), id);
    Ok(())
}

#[tauri::command]
pub async fn fix_missing_artwork(
    app: AppHandle,
    state: State<'_, AppState>,
    queue: State<'_, MetadataQueue>,
) -> AppResult<u32> {
    let ids: Vec<String> = {
        let db = lock_db(&state)?;
        let mut stmt =
            db.conn
                .prepare("SELECT id FROM games WHERE metadata_status != 'done'")?;
        let rows = stmt.query_map([], |row| row.get(0))?;
        let mut ids = Vec::new();
        for row in rows {
            ids.push(row?);
        }
        ids
    };
    let ctx = context(app, &state);
    let queued = ids
        .into_iter()
        .filter(|id| queue.enqueue(ctx.clone(), id.clone()))
        .count();
    Ok(queued as u32)
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ArtworkOption {
    pub id: i64,
    pub thumb: String,
    pub url: String,
    pub width: i64,
    pub height: i64,
    pub style: Option<String>,
    pub score: i64,
    pub mime: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ArtworkOptions {
    pub items: Vec<ArtworkOption>,
    pub has_more: bool,
    pub sgdb_game_id: i64,
}

const OPTIONS_PER_PAGE: u32 = 24;
const API_PAGE_SIZE: u32 = 50;

#[tauri::command]
pub async fn list_artwork_options(
    state: State<'_, AppState>,
    id: String,
    kind: String,
    page: u32,
) -> AppResult<ArtworkOptions> {
    let kind = ArtworkKind::parse(&kind)?;
    let (game, key) = {
        let db = lock_db(&state)?;
        (
            game_queries::get(&db.conn, &id)?,
            secrets::load(&db.conn),
        )
    };
    let key = key.ok_or_else(|| AppError::invalid("Add a SteamGridDB key in Settings first"))?;
    let sgdb_id = game
        .sgdb_game_id
        .ok_or_else(|| AppError::invalid("Search for this game on SteamGridDB first"))?;

    // The API pages 50 at a time; the picker shows 24, so map the offset onto
    // the API page and slice inside it. No item is ever skipped or repeated.
    let offset = page.saturating_mul(OPTIONS_PER_PAGE);
    let api_page = offset / API_PAGE_SIZE;
    let start = (offset % API_PAGE_SIZE) as usize;

    let sgdb = Sgdb::new(state.http.clone(), key);
    let images = match sgdb
        .list_images(kind, sgdb_id, api_page, kind.dimensions())
        .await
    {
        Ok(images) => images,
        Err(AppError::InvalidInput { .. }) if !kind.dimensions().is_empty() => {
            sgdb.list_images(kind, sgdb_id, api_page, &[]).await?
        }
        Err(error) => return Err(error),
    };

    // Never show another kind's shape in this picker (e.g. portrait covers
    // cropped into the horizontal-cover boxes): keep only images whose real
    // aspect ratio belongs to the requested kind.
    let images: Vec<_> = images
        .into_iter()
        .filter(|image| steamgriddb::matches_dimensions(kind, image.width, image.height))
        .collect();

    let items: Vec<ArtworkOption> = images
        .into_iter()
        .skip(start)
        .take(OPTIONS_PER_PAGE as usize)
        .map(|image| ArtworkOption {
            id: image.id,
            thumb: image.thumb.unwrap_or_else(|| image.url.clone()),
            url: image.url,
            width: image.width,
            height: image.height,
            style: image.style,
            score: image.score,
            mime: image.mime,
        })
        .collect();
    let has_more = items.len() == OPTIONS_PER_PAGE as usize;

    Ok(ArtworkOptions {
        items,
        has_more,
        sgdb_game_id: sgdb_id,
    })
}

// `rename_all` renames the variants ("sgdb"/"local"); `rename_all_fields`
// is what makes the struct variant fields camelCase on the wire
// (remoteId/remoteUrl), matching src/types.
#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum ArtworkSource {
    Sgdb { remote_id: i64, remote_url: String },
    Local { path: String },
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn artwork_source_accepts_camel_case_payloads() {
        let sgdb: ArtworkSource = serde_json::from_str(
            r#"{"type":"sgdb","remoteId":7,"remoteUrl":"https://cdn2.steamgriddb.com/x.png"}"#,
        )
        .expect("sgdb source must deserialize");
        match sgdb {
            ArtworkSource::Sgdb { remote_id, remote_url } => {
                assert_eq!(remote_id, 7);
                assert!(remote_url.ends_with("x.png"));
            }
            ArtworkSource::Local { .. } => panic!("expected the sgdb variant"),
        }

        let local: ArtworkSource =
            serde_json::from_str(r#"{"type":"local","path":"C:\\art\\cover.png"}"#)
                .expect("local source must deserialize");
        assert!(matches!(local, ArtworkSource::Local { .. }));
    }
}

#[tauri::command]
pub async fn set_artwork(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    kind: String,
    source: ArtworkSource,
) -> AppResult<()> {
    let kind = ArtworkKind::parse(&kind)?;
    let ctx = context(app, &state);

    match source {
        ArtworkSource::Sgdb {
            remote_id,
            remote_url,
        } => {
            let key = require_key(&state)?;
            let sgdb = Sgdb::new(state.http.clone(), key);
            let bytes = sgdb.download(&remote_url).await?;
            metadata_queue::save_artwork_bytes(
                &ctx,
                &id,
                kind,
                Some(remote_id),
                Some(&remote_url),
                "sgdb",
                &bytes,
            )
            .await?;
        }
        ArtworkSource::Local { path } => {
            let bytes = std::fs::read(&path)
                .map_err(|error| AppError::invalid(format!("Could not read image: {error}")))?;
            metadata_queue::save_artwork_bytes(&ctx, &id, kind, None, None, "local", &bytes)
                .await?;
        }
    }

    ctx.emit("game-updated", serde_json::json!({ "gameId": id }));
    Ok(())
}

#[tauri::command]
pub async fn reset_artwork(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    kind: String,
) -> AppResult<()> {
    let kind = ArtworkKind::parse(&kind)?;
    {
        let db = lock_db(&state)?;
        artwork_queries::delete(&db.conn, &id, kind.as_str())?;
    }
    let folder = state.data_dir.join("artwork").join(&id);
    if let Ok(entries) = std::fs::read_dir(&folder) {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().into_owned();
            if name.starts_with(&format!("{}.", kind.as_str())) {
                let _ = std::fs::remove_file(entry.path());
            }
        }
    }

    let ctx = context(app, &state);
    tauri::async_runtime::spawn(async move {
        if let Err(error) = metadata_queue::refresh_kind(&ctx, &id, kind).await {
            tracing::warn!(%error, "could not restore automatic artwork");
        }
        ctx.emit("game-updated", serde_json::json!({ "gameId": id }));
    });
    Ok(())
}

#[tauri::command]
pub async fn set_sgdb_key(state: State<'_, AppState>, key: String) -> AppResult<String> {
    let key = key.trim().to_string();
    if key.is_empty() {
        return Err(AppError::invalid("The API key is empty"));
    }
    let db = lock_db(&state)?;
    let source = secrets::store(&db.conn, &key)?;
    Ok(source.to_string())
}

#[tauri::command]
pub async fn test_sgdb_key(
    state: State<'_, AppState>,
    key: Option<String>,
) -> AppResult<bool> {
    let key = match key.map(|key| key.trim().to_string()).filter(|key| !key.is_empty()) {
        Some(key) => key,
        None => require_key(&state)?,
    };
    let sgdb = Sgdb::new(state.http.clone(), key);
    match sgdb.search_games("portal").await {
        Ok(_) => Ok(true),
        Err(AppError::InvalidInput { .. }) => Ok(false),
        Err(error) => Err(error),
    }
}

#[tauri::command]
pub async fn sgdb_key_status(state: State<'_, AppState>) -> AppResult<secrets::KeyStatus> {
    let db = lock_db(&state)?;
    Ok(secrets::status(&db.conn))
}
