use std::path::Path;

use tauri::State;
use uuid::Uuid;

use crate::db::games as game_queries;
use crate::error::{AppError, AppResult};
use crate::models::{Game, GameInput, GamePatch, ShortcutInfo};
use crate::services::shortcut;
use crate::services::title;
use crate::AppState;

#[tauri::command]
pub async fn list_games(state: State<'_, AppState>) -> AppResult<Vec<Game>> {
    let db = state
        .db
        .lock()
        .map_err(|_| AppError::internal("database lock is poisoned"))?;
    game_queries::list(&db.conn)
}

#[tauri::command]
pub async fn get_game(state: State<'_, AppState>, id: String) -> AppResult<Game> {
    let db = state
        .db
        .lock()
        .map_err(|_| AppError::internal("database lock is poisoned"))?;
    game_queries::get(&db.conn, &id)
}

#[tauri::command]
pub async fn add_game(state: State<'_, AppState>, input: GameInput) -> AppResult<Game> {
    let mut db = state
        .db
        .lock()
        .map_err(|_| AppError::internal("database lock is poisoned"))?;
    game_queries::insert(&mut db.conn, &input)
}

#[tauri::command]
pub async fn update_game(
    state: State<'_, AppState>,
    id: String,
    patch: GamePatch,
) -> AppResult<Game> {
    let mut db = state
        .db
        .lock()
        .map_err(|_| AppError::internal("database lock is poisoned"))?;
    game_queries::update(&mut db.conn, &id, &patch)
}

#[tauri::command]
pub async fn remove_game(state: State<'_, AppState>, id: String) -> AppResult<()> {
    // Ids are generated UUIDs. Parsing first also prevents path traversal in
    // the artwork folder that would otherwise be possible with a crafted id.
    Uuid::parse_str(&id).map_err(|_| AppError::invalid("Invalid game id"))?;

    let db = state
        .db
        .lock()
        .map_err(|_| AppError::internal("database lock is poisoned"))?;
    game_queries::remove(&db.conn, &id)?;

    let artwork_dir = state.data_dir.join("artwork").join(&id);
    if artwork_dir.exists() {
        std::fs::remove_dir_all(&artwork_dir).map_err(|error| {
            AppError::internal(format!("Could not remove artwork folder: {error}"))
        })?;
    }
    Ok(())
}

#[tauri::command]
pub async fn set_favorite(
    state: State<'_, AppState>,
    id: String,
    value: bool,
) -> AppResult<()> {
    let db = state
        .db
        .lock()
        .map_err(|_| AppError::internal("database lock is poisoned"))?;
    game_queries::set_bool(&db.conn, &id, "favorite", value)
}

#[tauri::command]
pub async fn set_hidden(
    state: State<'_, AppState>,
    id: String,
    value: bool,
) -> AppResult<()> {
    let db = state
        .db
        .lock()
        .map_err(|_| AppError::internal("database lock is poisoned"))?;
    game_queries::set_bool(&db.conn, &id, "hidden", value)
}

#[tauri::command]
pub async fn resolve_shortcut(path: String) -> AppResult<ShortcutInfo> {
    shortcut::resolve(Path::new(&path))
}

#[tauri::command]
pub async fn suggest_title(exe_path: String) -> AppResult<String> {
    Ok(title::suggest_title(&exe_path))
}

#[tauri::command]
pub async fn open_install_folder(state: State<'_, AppState>, id: String) -> AppResult<()> {
    let db = state
        .db
        .lock()
        .map_err(|_| AppError::internal("database lock is poisoned"))?;
    let game = game_queries::get(&db.conn, &id)?;
    drop(db);

    let exe_path = game
        .exe_path
        .ok_or_else(|| AppError::invalid("This game has no executable path"))?;
    let folder = Path::new(&exe_path)
        .parent()
        .ok_or_else(|| AppError::invalid("Could not determine the install folder"))?;
    tauri_plugin_opener::reveal_item_in_dir(folder)
        .map_err(|error| AppError::internal(format!("Could not open File Explorer: {error}")))
}
