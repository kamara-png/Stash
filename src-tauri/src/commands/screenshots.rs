//! Record in-game screenshots into the Media tab.
//!
//! Sources, in order:
//! - Steam's per-game screenshot folder (`userdata/<id>/760/remote/<appid>/screenshots`)
//!   — game-specific, so every file there belongs to this game.
//! - The shared capture folders (Xbox Game Bar `Videos\Captures` and
//!   `Pictures\Screenshots`) — only files taken since this game's latest
//!   play session started, so other games' captures are never misfiled.
//!
//! Found files are copied to `<data>/screenshots/<game_id>/` (deduplicated by
//! file name + size) and listed newest-first for the Media tab.

use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

use rusqlite::OptionalExtension;
use tauri::State;

use crate::error::{AppError, AppResult};
use crate::AppState;

const IMAGE_EXTS: [&str; 6] = ["jpg", "jpeg", "png", "webp", "bmp", "gif"];

fn is_image(path: &Path) -> bool {
    path.extension()
        .and_then(|ext| ext.to_str())
        .map(|ext| IMAGE_EXTS.iter().any(|known| known.eq_ignore_ascii_case(ext)))
        .unwrap_or(false)
}

fn modified_secs(path: &Path) -> i64 {
    std::fs::metadata(path)
        .and_then(|meta| meta.modified())
        .ok()
        .and_then(|time| time.duration_since(SystemTime::UNIX_EPOCH).ok())
        .map(|dur| dur.as_secs() as i64)
        .unwrap_or(0)
}

fn home_dir() -> Option<PathBuf> {
    std::env::var_os("USERPROFILE").map(PathBuf::from)
}

/// Steam install root from the registry (falls back to the default path).
fn steam_root() -> Option<PathBuf> {
    // A failed spawn must fall through to the default path below, not bail
    // out of the function - treat it like empty output.
    let text = crate::services::process::quiet_command("reg")
        .args(["query", r"HKCU\Software\Valve\Steam", "/v", "SteamPath"])
        .output()
        .map(|output| String::from_utf8_lossy(&output.stdout).into_owned())
        .unwrap_or_default();
    for line in text.lines() {
        if let Some((_, value)) = line.split_once("REG_SZ") {
            let value = value.trim();
            if !value.is_empty() {
                let path = PathBuf::from(value);
                if path.is_dir() {
                    return Some(path);
                }
            }
        }
    }
    let fallback = std::env::var_os("ProgramFiles(x86)")
        .map(PathBuf::from)
        .map(|root| root.join("Steam"));
    fallback.filter(|path| path.is_dir())
}

fn steam_screenshot_dirs(app_id: i64) -> Vec<PathBuf> {
    let Some(root) = steam_root() else {
        return Vec::new();
    };
    let userdata = root.join("userdata");
    let Ok(accounts) = std::fs::read_dir(&userdata) else {
        return Vec::new();
    };
    let mut dirs = Vec::new();
    for account in accounts.flatten() {
        let dir = account
            .path()
            .join("760")
            .join("remote")
            .join(app_id.to_string())
            .join("screenshots");
        if dir.is_dir() {
            dirs.push(dir);
        }
    }
    dirs
}

fn shared_capture_dirs() -> Vec<PathBuf> {
    let Some(home) = home_dir() else {
        return Vec::new();
    };
    [home.join("Pictures").join("Screenshots"), home.join("Videos").join("Captures")]
        .into_iter()
        .filter(|dir| dir.is_dir())
        .collect()
}

fn images_in(dir: &Path) -> Vec<PathBuf> {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return Vec::new();
    };
    entries
        .flatten()
        .map(|entry| entry.path())
        .filter(|path| path.is_file() && is_image(path))
        .collect()
}

fn dest_dir(state: &AppState, game_id: &str) -> PathBuf {
    state.data_dir.join("screenshots").join(game_id)
}

/// Copy new screenshots for this game from the capture folders. Returns how
/// many files were copied.
#[tauri::command]
pub async fn sync_game_screenshots(state: State<'_, AppState>, game_id: String) -> AppResult<u32> {
    // Steam AppID + latest session start (watermark for shared folders).
    let (steam_app_id, since) = {
        let db = state
            .db
            .lock()
            .map_err(|_| AppError::internal("database lock is poisoned"))?;
        let app_id: Option<i64> = db
            .conn
            .query_row("SELECT steam_app_id FROM games WHERE id = ?1", [&game_id], |row| {
                row.get(0)
            })
            .optional()?
            .flatten();
        let since: i64 = db
            .conn
            .query_row(
                "SELECT COALESCE(MAX(started_at), 0) FROM play_sessions WHERE game_id = ?1",
                [&game_id],
                |row| row.get(0),
            )
            .unwrap_or(0);
        (app_id, since)
    };

    let dest = dest_dir(&state, &game_id);
    std::fs::create_dir_all(&dest)
        .map_err(|error| AppError::internal(format!("Could not create screenshots folder: {error}")))?;

    // Dedupe by "name-size" so repeat syncs never copy the same file twice.
    let mut known: HashSet<String> = HashSet::new();
    for existing in images_in(&dest) {
        let size = std::fs::metadata(&existing).map(|meta| meta.len()).unwrap_or(0);
        if let Some(name) = existing.file_name().and_then(|name| name.to_str()) {
            known.insert(format!("{name}-{size}"));
        }
    }

    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Some(app_id) = steam_app_id {
        for dir in steam_screenshot_dirs(app_id) {
            candidates.extend(images_in(&dir));
        }
    }
    // Shared folders only count captures from the latest session onwards.
    if since > 0 {
        for dir in shared_capture_dirs() {
            candidates.extend(
                images_in(&dir).into_iter().filter(|path| modified_secs(path) >= since),
            );
        }
    }

    let mut copied = 0u32;
    for source in candidates {
        let size = std::fs::metadata(&source).map(|meta| meta.len()).unwrap_or(0);
        let Some(name) = source.file_name().and_then(|name| name.to_str()) else {
            continue;
        };
        let key = format!("{name}-{size}");
        if known.contains(&key) {
            continue;
        }
        // Steam names repeat across accounts; suffix the byte size to keep
        // distinct same-name files apart.
        let stem = source.file_stem().and_then(|s| s.to_str()).unwrap_or("screenshot");
        let dest_name = format!("{stem}-{size}.{}", source.extension().and_then(|e| e.to_str()).unwrap_or("png"));
        let target = dest.join(&dest_name);
        if target.exists() {
            known.insert(key);
            continue;
        }
        if std::fs::copy(&source, &target).is_ok() {
            known.insert(key);
            copied += 1;
        }
    }
    Ok(copied)
}

/// Recorded screenshot paths for a game, newest first.
#[tauri::command]
pub async fn list_game_screenshots(state: State<'_, AppState>, game_id: String) -> AppResult<Vec<String>> {
    let dest = dest_dir(&state, &game_id);
    let mut files = images_in(&dest);
    files.sort_by_key(|path| std::cmp::Reverse(modified_secs(path)));
    Ok(files
        .iter()
        .map(|path| path.to_string_lossy().into_owned())
        .collect())
}
