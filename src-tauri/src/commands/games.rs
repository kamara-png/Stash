use tauri::State;

use crate::db::games as game_queries;
use crate::error::{AppError, AppResult};
use crate::models::Game;
use crate::AppState;

#[tauri::command]
pub async fn list_games(state: State<'_, AppState>) -> AppResult<Vec<Game>> {
    let db = state
        .db
        .lock()
        .map_err(|_| AppError::internal("database lock is poisoned"))?;
    game_queries::list(&db.conn)
}
