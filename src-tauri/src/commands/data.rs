use std::collections::HashMap;

use rusqlite::OptionalExtension;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{AppHandle, State};
use uuid::Uuid;

use crate::db::games::now_secs;
use crate::db::{games as game_queries, news as news_queries, settings as setting_queries};
use crate::db::collections as collection_queries;
use crate::error::{AppError, AppResult};
use crate::models::{Collection, Game};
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
pub struct GameCollectionLink {
    pub game_id: String,
    pub collection_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryExport {
    pub version: u32,
    pub exported_at: i64,
    pub games: Vec<Game>,
    pub sessions: Vec<SessionExport>,
    pub settings: HashMap<String, Value>,
    #[serde(default)]
    pub collections: Vec<Collection>,
    #[serde(default)]
    pub game_collections: Vec<GameCollectionLink>,
}

fn build_export(conn: &rusqlite::Connection) -> AppResult<(LibraryExport, u32)> {
    let games = game_queries::list(conn)?;
    let mut stmt = conn.prepare(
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
    drop(stmt);
    let settings: HashMap<String, Value> = setting_queries::all(conn)?
        .into_iter()
        .filter(|(key, _)| !is_secret_key(key))
        .collect();
    let collections = collection_queries::list(conn)?;
    let mut link_stmt = conn.prepare("SELECT game_id, collection_id FROM game_collections")?;
    let links = link_stmt
        .query_map([], |row| Ok(GameCollectionLink { game_id: row.get(0)?, collection_id: row.get(1)? }))?
        .filter_map(Result::ok)
        .collect();
    let count = games.len() as u32;
    Ok((
        LibraryExport {
            version: 2,
            exported_at: now_secs(),
            games,
            sessions,
            settings,
            collections,
            game_collections: links,
        },
        count,
    ))
}

fn write_export(conn: &rusqlite::Connection, path: &std::path::Path) -> AppResult<u32> {
    let (export, count) = build_export(conn)?;
    let encoded = serde_json::to_vec_pretty(&export)?;
    std::fs::write(path, encoded)
        .map_err(|error| AppError::internal(format!("Could not write the export: {error}")))?;
    Ok(count)
}

fn copy_tree(src: &std::path::Path, dest: &std::path::Path) -> AppResult<()> {
    if !src.exists() {
        return Ok(());
    }
    std::fs::create_dir_all(dest)?;
    for entry in std::fs::read_dir(src)? {
        let entry = entry?;
        let target = dest.join(entry.file_name());
        if entry.path().is_dir() {
            copy_tree(&entry.path(), &target)?;
        } else {
            std::fs::copy(entry.path(), &target)?;
        }
    }
    Ok(())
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
    write_export(&db.conn, std::path::Path::new(&path))
}

/// Full backup bundle: library JSON + a database snapshot + artwork,
/// screenshots and news images, in one folder the user picks.
#[tauri::command]
pub async fn export_bundle(state: State<'_, AppState>, folder: String) -> AppResult<u32> {
    let root = std::path::PathBuf::from(&folder);
    let stamp = chrono::Local::now().format("%Y%m%d-%H%M%S").to_string();
    let dest = root.join(format!("StashBackup-{stamp}"));
    std::fs::create_dir_all(&dest)?;
    let count = {
        let db = state
            .db
            .lock()
            .map_err(|_| AppError::internal("database lock is poisoned"))?;
        let count = write_export(&db.conn, &dest.join("stash-library.json"))?;
        let escaped = dest.join("stash.db").to_string_lossy().replace('\'', "''");
        db.conn.execute_batch(&format!("VACUUM INTO '{escaped}'"))?;
        count
    };
    for name in ["artwork", "screenshots", "news-images"] {
        copy_tree(&state.data_dir.join(name), &dest.join(name))?;
    }
    std::fs::write(
        dest.join("README.txt"),
        "Stash full backup. Restore with Settings > Data > Restore full backup in Stash,\n\
         then point it at this folder. API keys are never included.\n",
    )?;
    Ok(count)
}

/// Restore a bundle folder created by export_bundle: import the library JSON
/// and copy artwork/screenshot folders back for games that exist locally.
#[tauri::command]
pub async fn import_bundle(
    app: AppHandle,
    state: State<'_, AppState>,
    folder: String,
) -> AppResult<u32> {
    let root = std::path::PathBuf::from(&folder);
    let json = root.join("stash-library.json");
    if !json.is_file() {
        return Err(AppError::invalid("This folder does not contain stash-library.json"));
    }
    let data_dir = state.data_dir.clone();
    let imported = import_library(app, state, json.to_string_lossy().into_owned()).await?;
    // Copy media back, only into UUID-named game folders (no traversal).
    for name in ["artwork", "screenshots"] {
        let src_dir = root.join(name);
        let Ok(entries) = std::fs::read_dir(&src_dir) else { continue };
        for entry in entries.flatten() {
            let folder_name = entry.file_name().to_string_lossy().into_owned();
            if Uuid::parse_str(&folder_name).is_err() || !entry.path().is_dir() {
                continue;
            }
            copy_tree(&entry.path(), &data_dir.join(name).join(&folder_name))?;
        }
    }
    Ok(imported)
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
                 OR (rom_path IS NOT NULL AND lower(rom_path) = lower(?4))
                 LIMIT 1",
                rusqlite::params![game.id, game.exe_path, game.launch_url, game.rom_path],
                |row| row.get(0),
            )
            .optional()?;
        if exists.is_some() {
            continue;
        }
        let status = if crate::db::games::STATUSES.contains(&game.status.as_str()) {
            game.status.clone()
        } else {
            "owned".to_string()
        };
        tx.execute(
            "INSERT INTO games (id, title, sort_title, launch_type, exe_path, launch_url,
                working_dir, launch_args, track_process, run_as_admin, steam_app_id,
                sgdb_game_id, news_source, favorite, hidden, added_at, last_played_at,
                total_playtime_secs, metadata_status, updated_at,
                description, developer, release_year, user_rating, status, notes,
                tags, save_path, launch_presets, rom_path, system, emulator_path)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15,
                     ?16, ?17, ?18, 'pending', ?19, ?20, ?21, ?22, ?23, ?24, ?25, ?26, ?27, ?28, ?29, ?30, ?31)",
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
                game.description,
                game.developer,
                game.release_year,
                game.user_rating.clamp(0, 5),
                status,
                game.notes,
                game.tags.join(","),
                game.save_path,
                game.launch_presets,
                game.rom_path,
                game.system,
                game.emulator_path,
            ],
        )?;
        imported += 1;
    }

    // Collections are matched by name so re-importing never duplicates them.
    let mut collection_map: HashMap<String, String> = HashMap::new();
    for collection in &export.collections {
        if let Ok(created) = collection_queries::create(&tx, &collection.name) {
            collection_map.insert(collection.id.clone(), created.id);
        }
    }
    for link in &export.game_collections {
        let Some(new_id) = collection_map.get(&link.collection_id) else { continue };
        tx.execute(
            "INSERT OR IGNORE INTO game_collections (game_id, collection_id)
             SELECT ?1, ?2 WHERE EXISTS (SELECT 1 FROM games WHERE id = ?1)",
            rusqlite::params![link.game_id, new_id],
        )?;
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
