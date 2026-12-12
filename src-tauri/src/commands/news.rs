use std::sync::Arc;

use serde::Serialize;
use tauri::{AppHandle, State};

use crate::db::{games as game_queries, news as news_queries};
use crate::error::{AppError, AppResult};
use crate::models::NewsItem;
use crate::services::news::{self, NewsContext, NewsQueue};
use crate::services::news_images;
use crate::AppState;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NewsResponse {
    pub items: Vec<NewsItem>,
    pub last_fetched_at: Option<i64>,
}

#[tauri::command]
pub async fn get_news(
    state: State<'_, AppState>,
    game_id: Option<String>,
    official_only: bool,
    unread_only: bool,
) -> AppResult<NewsResponse> {
    let db = state
        .db
        .lock()
        .map_err(|_| AppError::internal("database lock is poisoned"))?;
    let items = news_queries::list(
        &db.conn,
        game_id.as_deref(),
        official_only,
        unread_only,
        None,
    )?;
    let last_fetched_at = news_queries::last_fetched(&db.conn, game_id.as_deref())?;
    Ok(NewsResponse {
        items,
        last_fetched_at,
    })
}

#[tauri::command]
pub async fn refresh_news(
    app: AppHandle,
    state: State<'_, AppState>,
    queue: State<'_, Arc<NewsQueue>>,
    game_id: Option<String>,
) -> AppResult<u32> {
    let ctx = NewsContext {
        app,
        db: state.db.clone(),
        http: state.http.clone(),
    };

    match game_id {
        Some(id) => {
            let game = {
                let db = state
                    .db
                    .lock()
                    .map_err(|_| AppError::internal("database lock is poisoned"))?;
                game_queries::get(&db.conn, &id)?
            };
            if game.news_source == "off" {
                return Ok(0);
            }
            // A Game Page only refreshes when the cached news is an hour old.
            if !news::game_is_stale(&ctx, &id, news::PAGE_STALE_SECS) {
                return Ok(0);
            }
            let queued = queue.enqueue(
                ctx,
                game.id,
                game.title,
                game.steam_app_id,
                game.news_source,
            );
            Ok(u32::from(queued))
        }
        None => Ok(news::enqueue_stale(&ctx, &queue, news::PAGE_STALE_SECS)),
    }
}

/// Fetch a feed image once into the local cache and return its path, or
/// `null` when the URL is disallowed/fails. The webview then loads it through
/// the asset protocol instead of hotlinking an arbitrary remote host.
#[tauri::command]
pub async fn get_news_image(state: State<'_, AppState>, url: String) -> AppResult<Option<String>> {
    match news_images::cache_news_image(&state.http, &state.data_dir, &url).await {
        Ok(path) => Ok(Some(path.to_string_lossy().into_owned())),
        Err(error) => {
            tracing::debug!(%error, "news image unavailable");
            Ok(None)
        }
    }
}

#[tauri::command]
pub async fn mark_news_read(state: State<'_, AppState>, ids: Vec<String>) -> AppResult<()> {
    let db = state
        .db
        .lock()
        .map_err(|_| AppError::internal("database lock is poisoned"))?;
    news_queries::mark_read(&db.conn, &ids)
}
