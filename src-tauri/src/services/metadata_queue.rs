//! Background artwork/metadata jobs.
//!
//! At most three jobs run at once (a semaphore). Each job resolves the
//! SteamGridDB game, looks up the Steam AppID, then fetches and stores the five
//! artwork kinds. Network failures leave the game `pending` so it is retried
//! later instead of being marked as "not found".

use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use serde_json::json;
use tauri::{AppHandle, Emitter};
use tokio::sync::Semaphore;

use crate::db::games::now_secs;
use crate::db::{SharedDb, artwork as artwork_queries, games as game_queries};
use crate::error::{AppError, AppResult};
use crate::models::Artwork;
use crate::services::secrets;
use crate::services::steam;
use crate::services::steamgriddb::{self, ArtworkKind, Sgdb, SgdbImage};

pub const ALL_KINDS: [ArtworkKind; 5] = [
    ArtworkKind::Grid,
    ArtworkKind::Wide,
    ArtworkKind::Hero,
    ArtworkKind::Logo,
    ArtworkKind::Icon,
];

#[derive(Clone)]
pub struct MetadataContext {
    pub app: AppHandle,
    pub db: SharedDb,
    pub http: reqwest::Client,
    pub data_dir: PathBuf,
}

impl MetadataContext {
    pub fn emit(&self, event: &str, payload: serde_json::Value) {
        if let Err(error) = self.app.emit(event, payload) {
            tracing::warn!(%error, event, "could not emit event");
        }
    }

    fn progress(&self, game_id: &str, status: &str) {
        self.emit(
            "metadata-progress",
            json!({ "gameId": game_id, "status": status }),
        );
    }

    fn updated(&self, game_id: &str) {
        self.emit("game-updated", json!({ "gameId": game_id }));
    }

    fn toast(&self, level: &str, message: &str) {
        self.emit("toast", json!({ "level": level, "message": message }));
    }
}

/// Semaphore-backed queue that de-duplicates in-flight games.
pub struct MetadataQueue {
    semaphore: Arc<Semaphore>,
    inflight: Arc<Mutex<HashSet<String>>>,
}

impl Default for MetadataQueue {
    fn default() -> Self {
        Self::new()
    }
}

impl MetadataQueue {
    pub fn new() -> Self {
        Self {
            semaphore: Arc::new(Semaphore::new(3)),
            inflight: Arc::new(Mutex::new(HashSet::new())),
        }
    }

    /// Queue a full metadata refresh. Returns false when it is already queued.
    pub fn enqueue(&self, ctx: MetadataContext, game_id: String) -> bool {
        let Ok(mut inflight) = self.inflight.lock() else {
            return false;
        };
        if !inflight.insert(game_id.clone()) {
            return false;
        }
        drop(inflight);

        let semaphore = self.semaphore.clone();
        let inflight = self.inflight.clone();
        tauri::async_runtime::spawn(async move {
            let permit = semaphore.acquire().await;
            let result = refresh_game(&ctx, &game_id).await;
            if let Ok(mut set) = inflight.lock() {
                set.remove(&game_id);
            }
            drop(permit);

            match result {
                Ok(_) => {}
                Err(AppError::Network { message }) => {
                    ctx.progress(&game_id, "pending");
                    ctx.toast(
                        "info",
                        &format!("{message} Artwork will retry when you're back online."),
                    );
                }
                Err(error) => {
                    tracing::warn!(%error, game_id, "metadata job failed");
                    if let Ok(db) = ctx.db.lock() {
                        let _ = artwork_queries::set_metadata_status(
                            &db.conn,
                            &game_id,
                            "error",
                            now_secs(),
                        );
                    }
                    ctx.progress(&game_id, "error");
                    ctx.updated(&game_id);
                    ctx.toast("error", "Couldn't fetch artwork for this game.");
                }
            }
        });
        true
    }
}

fn extension_for(bytes: &[u8]) -> AppResult<(&'static str, image::DynamicImage)> {
    let format = image::guess_format(bytes)
        .map_err(|_| AppError::invalid("Downloaded artwork is not a supported image"))?;
    let image = image::load_from_memory(bytes)
        .map_err(|error| AppError::invalid(format!("Could not decode artwork: {error}")))?;
    let ext = match format {
        image::ImageFormat::Png => "png",
        image::ImageFormat::Jpeg => "jpg",
        image::ImageFormat::WebP => "webp",
        image::ImageFormat::Ico => "ico",
        _ => "png",
    };
    Ok((ext, image))
}

/// Write an image for one kind (temp file + rename), generate the 300x450 grid
/// thumbnail and upsert the artwork row.
pub async fn save_artwork_bytes(
    ctx: &MetadataContext,
    game_id: &str,
    kind: ArtworkKind,
    remote_id: Option<i64>,
    remote_url: Option<&str>,
    source: &str,
    bytes: &[u8],
) -> AppResult<Artwork> {
    // Decoding is a few milliseconds for typical artwork; this runs on a
    // background task, never on the UI thread.
    let (extension, decoded) = extension_for(bytes)?;
    let folder = ctx.data_dir.join("artwork").join(game_id);
    std::fs::create_dir_all(&folder)?;

    // Drop any previous file of this kind, whatever its extension.
    if let Ok(entries) = std::fs::read_dir(&folder) {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().into_owned();
            if name.starts_with(&format!("{}.", kind.as_str()))
                && !name.ends_with(".tmp")
            {
                let _ = std::fs::remove_file(entry.path());
            }
        }
    }

    let file_name = format!("{}.{extension}", kind.as_str());
    let final_path = folder.join(&file_name);
    let temp_path = folder.join(format!("{file_name}.tmp"));
    std::fs::write(&temp_path, bytes)?;
    std::fs::rename(&temp_path, &final_path)?;

    let thumb_path = if kind == ArtworkKind::Grid {
        let thumb = image::imageops::resize(
            &decoded,
            300,
            450,
            image::imageops::FilterType::Lanczos3,
        );
        let path = folder.join("grid_thumb.png");
        thumb
            .save(&path)
            .map_err(|error| AppError::internal(format!("Could not save thumbnail: {error}")))?;
        Some(path.to_string_lossy().into_owned())
    } else {
        None
    };

    let artwork = Artwork {
        kind: kind.as_str().to_string(),
        source: source.to_string(),
        remote_id,
        remote_url: remote_url.map(str::to_string),
        local_path: final_path.to_string_lossy().into_owned(),
        thumb_path,
        width: Some(i64::from(decoded.width())),
        height: Some(i64::from(decoded.height())),
        updated_at: now_secs(),
    };

    {
        let db = ctx
            .db
            .lock()
            .map_err(|_| AppError::internal("database lock is poisoned"))?;
        artwork_queries::upsert(&db.conn, game_id, &artwork)?;
    }
    Ok(artwork)
}

fn usable(image: &SgdbImage) -> bool {
    // Defence in depth: the API is asked for static images, but skip any
    // animated mime type that slips through.
    !image.url.is_empty()
        && image
            .mime
            .as_deref()
            .is_none_or(|mime| mime.starts_with("image/") && !mime.contains("gif"))
}

/// Fetch the best image of one kind for a SteamGridDB game and store it.
/// Returns true when something was saved.
pub async fn fetch_kind(
    ctx: &MetadataContext,
    sgdb: &Sgdb,
    game_id: &str,
    sgdb_game_id: i64,
    kind: ArtworkKind,
) -> AppResult<bool> {
    // Some games reject the dimension filter with HTTP 400; retry once
    // without it rather than losing the artwork entirely.
    let images = match sgdb
        .list_images(kind, sgdb_game_id, 0, kind.dimensions())
        .await
    {
        Ok(images) => images,
        Err(error @ AppError::InvalidInput { .. }) if !kind.dimensions().is_empty() => {
            tracing::warn!(%error, ?kind, "dimension filter rejected; retrying without it");
            sgdb.list_images(kind, sgdb_game_id, 0, &[]).await?
        }
        Err(error) => return Err(error),
    };
    // Hard dimension gate on top of the API filter (and its fallback): only
    // images whose real aspect ratio belongs to this kind may be stored.
    let static_images: Vec<SgdbImage> = images
        .into_iter()
        .filter(usable)
        .filter(|image| steamgriddb::matches_dimensions(kind, image.width, image.height))
        .collect();
    let Some(best) = steamgriddb::pick_best(&static_images) else {
        return Ok(false);
    };
    let best = best.clone();
    let bytes = sgdb.download(&best.url).await?;
    save_artwork_bytes(
        ctx,
        game_id,
        kind,
        Some(best.id),
        Some(&best.url),
        "sgdb",
        &bytes,
    )
    .await?;
    Ok(true)
}

/// Resolve the SGDB game id, saving it on the game. Returns None when the game
/// cannot be found.
async fn resolve_sgdb_id(
    ctx: &MetadataContext,
    sgdb: &Sgdb,
    game_id: &str,
    title: &str,
    existing: Option<i64>,
) -> AppResult<Option<i64>> {
    if let Some(id) = existing {
        return Ok(Some(id));
    }
    let results = sgdb.search_games(title).await?;
    let Some(first) = results.first() else {
        return Ok(None);
    };
    let id = first.id;
    if let Ok(db) = ctx.db.lock() {
        artwork_queries::set_remote_ids(&db.conn, game_id, Some(id), None, now_secs())?;
    }
    Ok(Some(id))
}

async fn resolve_steam_id(
    ctx: &MetadataContext,
    game_id: &str,
    title: &str,
    existing: Option<i64>,
    launch_url: Option<&str>,
) -> Option<i64> {
    let steam_id = existing
        .or_else(|| launch_url.and_then(steam::app_id_from_url))
        .or(match steam::search_app_id(&ctx.http, title).await {
            Ok(found) => found,
            Err(error) => {
                tracing::debug!(%error, "Steam store search failed; leaving AppID empty");
                None
            }
        });
    if steam_id.is_some()
        && let Ok(db) = ctx.db.lock()
    {
        let _ = artwork_queries::set_remote_ids(&db.conn, game_id, None, steam_id, now_secs());
    }
    steam_id
}

/// Full refresh for one game: resolve ids, fetch all four kinds, update status.
pub async fn refresh_game(ctx: &MetadataContext, game_id: &str) -> AppResult<String> {
    ctx.progress(game_id, "pending");

    let (game, key) = {
        let db = ctx
            .db
            .lock()
            .map_err(|_| AppError::internal("database lock is poisoned"))?;
        let game = game_queries::get(&db.conn, game_id)?;
        let key = secrets::load(&db.conn);
        (game, key)
    };

    let Some(key) = key else {
        ctx.progress(game_id, "pending");
        ctx.toast(
            "info",
            "Add a SteamGridDB key in Settings to fetch artwork.",
        );
        return Ok("pending".to_string());
    };

    let sgdb = Sgdb::new(ctx.http.clone(), key);
    let Some(sgdb_id) =
        resolve_sgdb_id(ctx, &sgdb, game_id, &game.title, game.sgdb_game_id).await?
    else {
        finish_status(ctx, game_id, "not_found")?;
        return Ok("not_found".to_string());
    };

    resolve_steam_id(
        ctx,
        game_id,
        &game.title,
        game.steam_app_id,
        game.launch_url.as_deref(),
    )
    .await;

    let mut saved = 0usize;
    for kind in ALL_KINDS {
        match fetch_kind(ctx, &sgdb, game_id, sgdb_id, kind).await {
            Ok(true) => saved += 1,
            Ok(false) => {}
            // One missing kind should not abort the others.
            Err(error @ AppError::Network { .. }) => return Err(error),
            Err(error) => tracing::warn!(%error, ?kind, "could not fetch artwork"),
        }
    }

    let status = if saved > 0 { "done" } else { "not_found" };
    finish_status(ctx, game_id, status)?;
    Ok(status.to_string())
}

fn finish_status(ctx: &MetadataContext, game_id: &str, status: &str) -> AppResult<()> {
    {
        let db = ctx
            .db
            .lock()
            .map_err(|_| AppError::internal("database lock is poisoned"))?;
        artwork_queries::set_metadata_status(&db.conn, game_id, status, now_secs())?;
    }
    ctx.progress(game_id, status);
    ctx.updated(game_id);
    Ok(())
}

/// Re-fetch a single kind (used by "Reset to automatic").
pub async fn refresh_kind(
    ctx: &MetadataContext,
    game_id: &str,
    kind: ArtworkKind,
) -> AppResult<()> {
    let (game, key) = {
        let db = ctx
            .db
            .lock()
            .map_err(|_| AppError::internal("database lock is poisoned"))?;
        let game = game_queries::get(&db.conn, game_id)?;
        let key = secrets::load(&db.conn);
        (game, key)
    };
    let key = key.ok_or_else(|| AppError::invalid("Add a SteamGridDB key in Settings first"))?;
    let sgdb = Sgdb::new(ctx.http.clone(), key);
    let sgdb_id = resolve_sgdb_id(ctx, &sgdb, game_id, &game.title, game.sgdb_game_id)
        .await?
        .ok_or_else(|| AppError::not_found("This game was not found on SteamGridDB"))?;
    fetch_kind(ctx, &sgdb, game_id, sgdb_id, kind).await?;
    ctx.updated(game_id);
    Ok(())
}
