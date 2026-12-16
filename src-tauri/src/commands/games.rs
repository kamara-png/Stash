use std::path::Path;

use tauri::State;
use uuid::Uuid;

use crate::db::collections as collection_queries;
use crate::db::games::{self as game_queries, now_secs};
use crate::db::{artwork as artwork_queries, news as news_queries};
use crate::error::{AppError, AppResult};
use crate::models::{Game, GameInput, GamePatch, ShortcutInfo};
use crate::services::shortcut;
use crate::services::title;
use crate::AppState;

/// Attach the data that lives in side tables (artwork and unread news) to a
/// list of games in a single pass.
fn decorate(conn: &rusqlite::Connection, games: &mut [Game]) -> AppResult<()> {
    artwork_queries::for_games(conn, games)?;
    collection_queries::for_games(conn, games)?;
    let unread =
        news_queries::unread_official_game_ids(conn, now_secs() - 7 * 24 * 3600)?;
    for game in games {
        game.unread_news = unread.contains(&game.id);
    }
    Ok(())
}

fn decorate_one(conn: &rusqlite::Connection, game: Game) -> AppResult<Game> {
    let mut games = vec![game];
    decorate(conn, &mut games)?;
    games
        .pop()
        .ok_or_else(|| AppError::internal("game vanished while loading"))
}

#[tauri::command]
pub async fn list_games(state: State<'_, AppState>) -> AppResult<Vec<Game>> {
    let db = state
        .db
        .lock()
        .map_err(|_| AppError::internal("database lock is poisoned"))?;
    let mut games = game_queries::list(&db.conn)?;
    decorate(&db.conn, &mut games)?;
    Ok(games)
}

#[tauri::command]
pub async fn get_game(state: State<'_, AppState>, id: String) -> AppResult<Game> {
    let db = state
        .db
        .lock()
        .map_err(|_| AppError::internal("database lock is poisoned"))?;
    let game = game_queries::get(&db.conn, &id)?;
    decorate_one(&db.conn, game)
}

#[tauri::command]
pub async fn add_game(state: State<'_, AppState>, input: GameInput) -> AppResult<Game> {
    let mut db = state
        .db
        .lock()
        .map_err(|_| AppError::internal("database lock is poisoned"))?;
    let game = game_queries::insert(&mut db.conn, &input)?;
    decorate_one(&db.conn, game)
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
    let game = game_queries::update(&mut db.conn, &id, &patch)?;
    decorate_one(&db.conn, game)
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

    let Some(exe_path) = game.exe_path.clone() else {
        return Err(AppError::invalid("This game has no executable path"));
    };
    let folder = Path::new(&exe_path)
        .parent()
        .ok_or_else(|| AppError::invalid("Could not determine the install folder"))?;
    tauri_plugin_opener::reveal_item_in_dir(folder)
        .map_err(|error| AppError::internal(format!("Could not open File Explorer: {error}")))
}
