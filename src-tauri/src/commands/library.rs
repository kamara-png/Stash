//! 0.3.0 library features: collections, scanning, health check, save
//! backups, power actions, Steam trailers/achievements.

use std::collections::HashMap;
use std::path::Path;

use serde::Serialize;
use tauri::State;
use uuid::Uuid;

use crate::db::collections as collection_queries;
use crate::db::games as game_queries;
use crate::db::{artwork as artwork_queries, settings as setting_queries};
use crate::error::{AppError, AppResult};
use crate::models::{Collection, DetectedGame};
use crate::services::{saves, scan};
use crate::AppState;

fn lock(state: &AppState) -> AppResult<std::sync::MutexGuard<'_, crate::db::Db>> {
    state.db.lock().map_err(|_| AppError::internal("database lock is poisoned"))
}

// --- Collections -----------------------------------------------------------

#[tauri::command]
pub async fn list_collections(state: State<'_, AppState>) -> AppResult<Vec<Collection>> {
    let db = lock(&state)?;
    collection_queries::list(&db.conn)
}

#[tauri::command]
pub async fn create_collection(state: State<'_, AppState>, name: String) -> AppResult<Collection> {
    let db = lock(&state)?;
    collection_queries::create(&db.conn, &name)
}

#[tauri::command]
pub async fn set_game_collections(
    state: State<'_, AppState>,
    id: String,
    collection_ids: Vec<String>,
) -> AppResult<()> {
    let mut db = lock(&state)?;
    collection_queries::set_for_game(&mut db.conn, &id, &collection_ids)
}

// --- Scanning --------------------------------------------------------------

#[tauri::command]
pub async fn scan_folder(path: String) -> AppResult<Vec<DetectedGame>> {
    scan::scan_folder(Path::new(&path))
}

#[tauri::command]
pub async fn scan_steam() -> AppResult<Vec<DetectedGame>> {
    scan::scan_steam()
}

#[tauri::command]
pub async fn scan_epic() -> AppResult<Vec<DetectedGame>> {
    scan::scan_epic()
}

// --- Library health --------------------------------------------------------

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HealthItem {
    pub id: String,
    pub title: String,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DuplicateGroup {
    pub title: String,
    pub detail: String,
    pub count: i64,
    pub ids: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct LibraryHealth {
    pub missing: Vec<HealthItem>,
    pub missing_artwork: Vec<HealthItem>,
    pub never_played: Vec<HealthItem>,
    pub duplicates: Vec<DuplicateGroup>,
}

#[tauri::command]
pub async fn library_health(state: State<'_, AppState>) -> AppResult<LibraryHealth> {
    let db = lock(&state)?;
    let mut games = game_queries::list(&db.conn)?;
    artwork_queries::for_games(&db.conn, &mut games)?;
    drop(db);

    let mut health = LibraryHealth::default();
    let mut groups: HashMap<String, (String, Vec<String>)> = HashMap::new();
    for game in &games {
        if game.launch_type == "exe"
            && game.exe_path.as_deref().is_some_and(|p| !Path::new(p).is_file())
        {
            health.missing.push(HealthItem {
                id: game.id.clone(),
                title: game.title.clone(),
                detail: game.exe_path.clone().unwrap_or_default(),
            });
        }
        if game.artwork.is_empty() {
            health.missing_artwork.push(HealthItem {
                id: game.id.clone(),
                title: game.title.clone(),
                detail: "No artwork downloaded".into(),
            });
        }
        if game.total_playtime_secs == 0 && game.last_played_at.is_none() {
            health.never_played.push(HealthItem {
                id: game.id.clone(),
                title: game.title.clone(),
                detail: "Added but never played".into(),
            });
        }
        let key = game.exe_path.clone().map(|p| format!("exe:{}", p.to_lowercase()))
            .or_else(|| game.launch_url.clone().map(|u| format!("url:{}", u.to_lowercase())));
        if let Some(key) = key {
            let entry = groups.entry(key).or_insert_with(|| (game.title.clone(), Vec::new()));
            entry.1.push(game.id.clone());
        }
    }
    health.duplicates = groups.into_values()
        .filter(|(_, ids)| ids.len() > 1)
        .map(|(title, ids)| DuplicateGroup {
            detail: format!("{} entries share the same launch target", ids.len()),
            count: ids.len() as i64,
            title,
            ids,
        })
        .collect();
    Ok(health)
}

// --- Save backups ----------------------------------------------------------

#[tauri::command]
pub async fn backup_save(state: State<'_, AppState>, id: String) -> AppResult<String> {
    let (save_path, data_dir) = {
        let db = lock(&state)?;
        let game = game_queries::get(&db.conn, &id)?;
        let path = game.save_path.clone()
            .ok_or_else(|| AppError::invalid("No save folder is set for this game. Set one in Properties."))?;
        (path, state.data_dir.clone())
    };
    // Validate id the same way remove_game does before it touches the disk.
    Uuid::parse_str(&id).map_err(|_| AppError::invalid("Invalid game id"))?;
    let dest = saves::backup(&data_dir, &id, Path::new(&save_path))?;
    Ok(dest.to_string_lossy().into_owned())
}

// --- Power -----------------------------------------------------------------

#[tauri::command]
pub async fn system_power(action: String) -> AppResult<()> {
    let (program, args): (&str, &[&str]) = match action.as_str() {
        "sleep" => ("rundll32.exe", &["powrprof.dll,SetSuspendState", "0,1,0"]),
        "restart" => ("shutdown.exe", &["/r", "/t", "10"]),
        "shutdown" => ("shutdown.exe", &["/s", "/t", "10"]),
        "cancel_shutdown" => ("shutdown.exe", &["/a"]),
        other => return Err(AppError::invalid(format!("Unknown power action: {other}"))),
    };
    std::process::Command::new(program)
        .args(args)
        .spawn()
        .map_err(|e| AppError::internal(format!("Could not run the power action: {e}")))?;
    Ok(())
}

// --- Steam trailer & achievements -----------------------------------------

#[tauri::command]
pub async fn get_game_trailer(state: State<'_, AppState>, id: String) -> AppResult<Option<String>> {
    let app_id = {
        let db = lock(&state)?;
        game_queries::get(&db.conn, &id)?.steam_app_id
    };
    let Some(app_id) = app_id else { return Ok(None) };
    crate::services::steam::fetch_trailer(&state.http, app_id).await
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SteamKeyStatus {
    pub has_key: bool,
    pub source: Option<String>,
    pub steam_id: Option<String>,
}

#[tauri::command]
pub async fn steam_key_status(state: State<'_, AppState>) -> AppResult<SteamKeyStatus> {
    let db = lock(&state)?;
    let status = crate::services::secrets::steam_status(&db.conn);
    let steam_id = setting_queries::all(&db.conn)?
        .get("steamId64")
        .and_then(|v| v.as_str())
        .map(str::to_string);
    Ok(SteamKeyStatus { has_key: status.has_key, source: status.source, steam_id })
}

#[tauri::command]
pub async fn set_steam_key(state: State<'_, AppState>, key: String) -> AppResult<String> {
    let trimmed = key.trim();
    if trimmed.is_empty() {
        return Err(AppError::invalid("Paste a Steam Web API key first"));
    }
    let db = lock(&state)?;
    Ok(crate::services::secrets::store_steam(&db.conn, trimmed)?.to_string())
}

#[tauri::command]
pub async fn get_game_achievements(
    state: State<'_, AppState>,
    id: String,
) -> AppResult<Option<crate::services::steam::AchievementSummary>> {
    let (app_id, api_key, steam_id) = {
        let db = lock(&state)?;
        let game = game_queries::get(&db.conn, &id)?;
        let key = crate::services::secrets::load_steam(&db.conn);
        let sid = setting_queries::all(&db.conn)?
            .get("steamId64")
            .and_then(|v| v.as_str())
            .map(str::to_string);
        (game.steam_app_id, key, sid)
    };
    let (Some(app_id), Some(api_key), Some(steam_id)) = (app_id, api_key, steam_id) else {
        return Ok(None);
    };
    if steam_id.trim().is_empty() { return Ok(None); }
    crate::services::steam::fetch_player_achievements(&state.http, &api_key, steam_id.trim(), app_id).await
}
