use std::collections::HashMap;

use rusqlite::OptionalExtension;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{AppHandle, State};

use crate::db::games::now_secs;
use crate::db::{games as game_queries, news as news_queries, settings as setting_queries};
use crate::error::{AppError, AppResult};
use crate::models::Game;
use crate::services::tray;
use crate::AppState;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionExport {
    pub id: i64,
    pub game_id: String,
    pub started_at: i64,
    pub ended_at: Option<i64>,
    pub last_heartbeat_at: i64,
    pub duration_secs: Option<i64>,
    pub launched_by: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryExport {
    pub version: u32,
    pub exported_at: i64,
    pub games: Vec<Game>,
    pub sessions: Vec<SessionExport>,
    pub settings: HashMap<String, Value>,
}

/// Secrets never leave the machine in an export.
fn is_secret_key(key: &str) -> bool {
    let lower = key.to_lowercase();
    lower.contains("key") || lower.contains("secret") || lower.contains("token")
}

#[tauri::command]
pub async fn export_library(state: State<'_, AppState>, path: String) -> AppResult<u32> {
    let db = state
        .db
        .lock()
        .map_err(|_| AppError::internal("database lock is poisoned"))?;

    let games = game_queries::list(&db.conn)?;
    let mut stmt = db.conn.prepare(
        "SELECT id, game_id, started_at, ended_at, last_heartbeat_at, duration_secs, launched_by
         FROM play_sessions ORDER BY id",
    )?;
    let sessions: Vec<SessionExport> = stmt
        .query_map([], |row| {
            Ok(SessionExport {
                id: row.get(0)?,
                game_id: row.get(1)?,
                started_at: row.get(2)?,
                ended_at: row.get(3)?,
                last_heartbeat_at: row.get(4)?,
                duration_secs: row.get(5)?,
                launched_by: row.get(6)?,
            })
        })?
        .filter_map(Result::ok)
        .collect();

    let settings: HashMap<String, Value> = setting_queries::all(&db.conn)?
        .into_iter()
        .filter(|(key, _)| !is_secret_key(key))
        .collect();

    let export = LibraryExport {
        version: 1,
        exported_at: now_secs(),
        games: games.clone(),
        sessions,
        settings,
    };
    let encoded = serde_json::to_vec_pretty(&export)?;
    std::fs::write(&path, encoded)
        .map_err(|error| AppError::internal(format!("Could not write the export: {error}")))?;
    Ok(games.len() as u32)
}

#[tauri::command]
pub async fn import_library(
    app: AppHandle,
    state: State<'_, AppState>,
    path: String,
) -> AppResult<u32> {
    let raw = std::fs::read(&path)
        .map_err(|error| AppError::invalid(format!("Could not read the file: {error}")))?;
    let export: LibraryExport = serde_json::from_slice(&raw)
        .map_err(|_| AppError::invalid("This is not a Stash library export"))?;

    let mut db = state
        .db
        .lock()
        .map_err(|_| AppError::internal("database lock is poisoned"))?;
    let tx = db.conn.transaction()?;
    let mut imported = 0u32;

    for game in &export.games {
        // Skip duplicates: same id, or the same launch target already present.
        let exists: Option<i64> = tx
            .query_row(
                "SELECT 1 FROM games WHERE id = ?1
                 OR (exe_path IS NOT NULL AND lower(exe_path) = lower(?2))
                 OR (launch_url IS NOT NULL AND lower(launch_url) = lower(?3))
                 LIMIT 1",
                rusqlite::params![game.id, game.exe_path, game.launch_url],
                |row| row.get(0),
            )
            .optional()?;
        if exists.is_some() {
            continue;
        }
        tx.execute(
            "INSERT INTO games (id, title, sort_title, launch_type, exe_path, launch_url,
                working_dir, launch_args, track_process, run_as_admin, steam_app_id,
                sgdb_game_id, news_source, favorite, hidden, added_at, last_played_at,
                total_playtime_secs, metadata_status, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15,
                     ?16, ?17, ?18, 'pending', ?19)",
            rusqlite::params![
                game.id,
                game.title,
                game.sort_title,
                game.launch_type,
                game.exe_path,
                game.launch_url,
                game.working_dir,
                game.launch_args,
                game.track_process,
                i64::from(game.run_as_admin),
                game.steam_app_id,
                game.sgdb_game_id,
                game.news_source,
                i64::from(game.favorite),
                i64::from(game.hidden),
                game.added_at,
                game.last_played_at,
                game.total_playtime_secs,
                game.updated_at,
            ],
        )?;
        imported += 1;
    }

    // Sessions attach to games that exist locally, keeping their original ids
    // where possible and dropping duplicates.
    for session in &export.sessions {
        tx.execute(
            "INSERT OR IGNORE INTO play_sessions
                (id, game_id, started_at, ended_at, last_heartbeat_at, duration_secs, launched_by)
             SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7
             WHERE EXISTS (SELECT 1 FROM games WHERE id = ?2)",
            rusqlite::params![
                session.id,
                session.game_id,
                session.started_at,
                session.ended_at,
                session.last_heartbeat_at,
                session.duration_secs,
                session.launched_by,
            ],
        )?;
    }

    // Totals are derived from sessions so imports can never double-count.
    tx.execute(
        "UPDATE games SET
            total_playtime_secs = COALESCE((
                SELECT SUM(duration_secs) FROM play_sessions
                WHERE play_sessions.game_id = games.id AND duration_secs IS NOT NULL
            ), 0),
            last_played_at = COALESCE((
                SELECT MAX(ended_at) FROM play_sessions
                WHERE play_sessions.game_id = games.id AND ended_at IS NOT NULL
            ), last_played_at)",
        [],
    )?;

    for (key, value) in &export.settings {
        if is_secret_key(key) {
            continue;
        }
        let encoded = serde_json::to_string(value)?;
        tx.execute(
            "INSERT INTO settings (key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            rusqlite::params![key, encoded],
        )?;
    }

    tx.commit()?;
    drop(db);

    tray::rebuild(&app);
    Ok(imported)
}

#[tauri::command]
pub async fn open_data_folder(app: AppHandle, state: State<'_, AppState>) -> AppResult<()> {
    tray::open_folder(&app, &state.data_dir)
        .map_err(|error| AppError::internal(format!("Could not open the folder: {error}")))
}

#[tauri::command]
pub async fn open_logs_folder(app: AppHandle, state: State<'_, AppState>) -> AppResult<()> {
    let logs = state.data_dir.join("logs");
    std::fs::create_dir_all(&logs)?;
    tray::open_folder(&app, &logs)
        .map_err(|error| AppError::internal(format!("Could not open the folder: {error}")))
}

#[tauri::command]
pub async fn clear_news_cache(state: State<'_, AppState>) -> AppResult<()> {
    let db = state
        .db
        .lock()
        .map_err(|_| AppError::internal("database lock is poisoned"))?;
    news_queries::clear(&db.conn)
}
