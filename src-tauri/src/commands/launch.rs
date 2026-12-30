use std::path::Path;
use std::sync::Arc;

use serde::Serialize;
use serde_json::json;
use tauri::{AppHandle, Emitter, Manager, State};

use crate::db::games as game_queries;
use crate::db::playtime as session_queries;
use crate::db::settings as setting_queries;
use crate::error::{AppError, AppResult};
use crate::services::args::split_args;
use crate::services::launcher::launch_exe;
use crate::services::process::ProcessInfo;
use crate::services::process_watch::{self, SessionManager, SessionSpec};
use crate::services::tray;
use crate::AppState;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LaunchResult {
    pub session_id: Option<i64>,
    pub pid: Option<u32>,
}

fn lock_db(state: &AppState) -> AppResult<std::sync::MutexGuard<'_, crate::db::Db>> {
    state
        .db
        .lock()
        .map_err(|_| AppError::internal("database lock is poisoned"))
}

/// Pure: build emulator arguments for a ROM launch. A "{rom}" token is
/// replaced with the ROM path (so users can place it, e.g. after flags);
/// without one the ROM path is appended as the final argument.
fn rom_launch_args(args: &[String], rom_path: &str) -> Vec<String> {
    if args.iter().any(|arg| arg == "{rom}") {
        args.iter()
            .map(|arg| {
                if arg == "{rom}" {
                    rom_path.to_string()
                } else {
                    arg.clone()
                }
            })
            .collect()
    } else {
        let mut out = args.to_vec();
        out.push(rom_path.to_string());
        out
    }
}

async fn launch_impl(
    app: &AppHandle,
    state: &AppState,
    sessions: &Arc<SessionManager>,
    id: &str,
    args_override: Option<String>,
    input_launch_anyway: bool,
    input_anticheat_confirmed: bool,
) -> AppResult<LaunchResult> {
    let game = {
        let db = lock_db(state)?;
        game_queries::get(&db.conn, id)?
    };

    // Snapshot saves before launching when the game has a save folder set
    // (Settings → Library → "Back up saves before launching", on by default).
    // Failures never block the launch.
    if let Some(save_path) = game.save_path.clone() {
        let enabled = {
            let db = lock_db(state)?;
            setting_queries::all(&db.conn)
                .ok()
                .and_then(|s| s.get("saveBackups").and_then(|v| v.as_bool()))
                .unwrap_or(true)
        };
        if enabled
            && let Err(error) =
                crate::services::saves::backup(&state.data_dir, id, Path::new(&save_path))
        {
            tracing::warn!(game = %game.title, %error, "save backup before launch failed");
        }
    }

    // Stash Input: create the virtual controller BEFORE spawning the game
    // (some games only detect controllers at startup). Failures only warn:
    // they must never block launching or playtime. The physical-pad warning
    // with Recheck / Launch anyway happens in the UI; `input_launch_anyway`
    // is the UI's answer, and tray launches pass true (no UI to ask).
    //
    // Anti-cheat gate (0.4.1): when anti-cheat is detected for this game,
    // Stash Input only starts after the user confirms the ban-risk warning
    // in the UI. Unconfirmed foreground launches are refused with the same
    // INVALID error the UI's preflight uses (the UI shows its dialog first;
    // this is defence in depth for tray/other launches).
    let input_manager = app.state::<Arc<crate::services::input::InputManager>>();
    let mut input_started = false;
    let mut anticheat_blocked = false;
    if game.input_enabled {
        let (detected, detail) = crate::services::anticheat::is_anticheat_game(
            &state.http,
            &game,
            game_queries::now_secs(),
        )
        .await;
        let _ = detected;
        if (detected || game.anticheat_checked_at.is_none())
            && let Ok(db) = lock_db(state) {
                let _ = crate::services::anticheat::persist(
                    &db.conn,
                    id,
                    detected,
                    detail.as_deref(),
                    game_queries::now_secs(),
                );
            }
        if detected && !input_anticheat_confirmed {
            if !input_launch_anyway {
                // Foreground UI launch: the UI shows its confirmation dialog
                // first; reaching here unconfirmed means it was skipped.
                return Err(AppError::invalid(format!(
                    "Anti-cheat detected ({}) for {}. Stash Input needs the ban-risk warning confirmed first.",
                    detail.as_deref().unwrap_or("protected game"),
                    game.title
                )));
            }
            // Tray/grid launches have no dialog: launch the game WITHOUT
            // Stash Input and tell the user why (never silently simulate).
            let _ = app.emit(
                "toast",
                json!({
                    "level": "info",
                    "message": format!("Stash Input not started for {}: anti-cheat detected ({}). Confirm the warning on the game page to use it.", game.title, detail.as_deref().unwrap_or("protected game"))
                }),
            );
            anticheat_blocked = true;
        }
    }
    if game.input_enabled && !anticheat_blocked {
        let will_track = game.track_process.is_some()
            || ((game.launch_type == "exe" || game.launch_type == "rom") && !game.run_as_admin);
        if !will_track {
            tracing::warn!(
                game = %game.title,
                "Stash Input needs a tracked process to know when to stop; not started"
            );
            let _ = app.emit(
                "toast",
                json!({
                    "level": "info",
                    "message": format!("Stash Input is on for {} but this game has no Track process, so it cannot know when to stop. Set Track process in Properties.", game.title)
                }),
            );
        } else {
            let preflight = input_manager.preflight();
            if !input_launch_anyway && !preflight.physical_slots.is_empty() {
                return Err(AppError::invalid(
                    "A physical controller is connected and the game may ignore the virtual controller. Disconnect it, or launch anyway from the warning dialog.",
                ));
            }
            if !preflight.physical_slots.is_empty() {
                tracing::warn!(
                    slots = ?preflight.physical_slots,
                    "physical controller connected alongside Stash Input virtual pad"
                );
            }
            let mut names: std::collections::HashSet<String> = std::collections::HashSet::new();
            if let Some(track) = game.track_process.as_deref() {
                names.insert(track.to_lowercase());
            }
            if let Some(exe) = game.exe_path.as_deref()
                && let Some(file) = Path::new(exe).file_name() {
                    names.insert(file.to_string_lossy().to_lowercase());
                }
            if game.launch_type == "rom"
                && let Some(emulator) = game.emulator_path.as_deref()
                && let Some(file) = Path::new(emulator).file_name() {
                    names.insert(file.to_string_lossy().to_lowercase());
                }
            let profile = crate::services::input::profile::parse_or_default(
                game.input_profile.as_deref(),
            );
            match input_manager.start(id, profile, names, false) {
                Ok(status) => {
                    input_started = true;
                    tracing::info!(slot = ?status.slot, "Stash Input virtual pad created");
                }
                Err(error) => {
                    tracing::warn!(game = %game.title, %error, "Stash Input unavailable; launching without it");
                    let _ = app.emit(
                        "toast",
                        json!({
                            "level": "info",
                            "message": format!("Stash Input could not start for {}: {error}", game.title)
                        }),
                    );
                }
            }
        }
    }

    let started_at = game_queries::now_secs();

    let pid_result: AppResult<Option<u32>> = (|| {
        Ok(match game.launch_type.as_str() {
            "url" => {
                let url = game
                    .launch_url
                    .as_deref()
                    .ok_or_else(|| AppError::invalid("This game has no launch URL"))?;
                tauri_plugin_opener::open_url(url, None::<&str>).map_err(|error| {
                    AppError::internal(format!("Could not open launcher URL: {error}"))
                })?;
                None
            }
            "exe" => {
                let exe = Path::new(
                    game.exe_path
                        .as_deref()
                        .ok_or_else(|| AppError::invalid("This game has no executable path"))?,
                );
                if !exe.is_file() {
                    return Err(AppError::not_found(
                        "The game executable no longer exists. Update its path in Properties.",
                    ));
                }
                let working_dir = game.working_dir.as_deref().map(Path::new);
                let args = split_args(
                    args_override
                        .as_deref()
                        .unwrap_or(game.launch_args.as_deref().unwrap_or_default()),
                );
                launch_exe(exe, working_dir, &args, game.run_as_admin)?
            }
            "rom" => {
                let emulator_str = game
                    .emulator_path
                    .as_deref()
                    .filter(|s| !s.trim().is_empty())
                    .ok_or_else(|| {
                        AppError::invalid(
                            "This game has no emulator path. Update the emulator in Properties.",
                        )
                    })?;
                let emulator = Path::new(emulator_str);
                if !emulator.is_file() {
                    return Err(AppError::not_found(
                        "The emulator no longer exists. Update the emulator in Properties.",
                    ));
                }
                let rom_str = game
                    .rom_path
                    .as_deref()
                    .filter(|s| !s.trim().is_empty())
                    .ok_or_else(|| {
                        AppError::invalid("This game has no ROM path. Update the ROM in Properties.")
                    })?;
                if !Path::new(rom_str).is_file() {
                    return Err(AppError::not_found(
                        "The ROM file no longer exists. Update the ROM in Properties.",
                    ));
                }
                let working_dir = game.working_dir.as_deref().map(Path::new);
                let base_args = split_args(
                    args_override
                        .as_deref()
                        .unwrap_or(game.launch_args.as_deref().unwrap_or_default()),
                );
                let args = rom_launch_args(&base_args, rom_str);
                launch_exe(emulator, working_dir, &args, game.run_as_admin)?
            }
            other => {
                return Err(AppError::invalid(format!("Unsupported launch type: {other}")));
            }
        })
    })();
    let pid = match pid_result {
        Ok(pid) => pid,
        Err(error) => {
            // The spawn failed after the virtual pad was created: unplug it
            // now so nothing leaks past a launch that never happened.
            if input_started {
                input_manager.stop_game(id);
            }
            return Err(error);
        }
    };
    if input_started {
        if let Some(pid) = pid {
            input_manager.set_root_pid(id, pid);
        }
        let status = input_manager.status(&[]);
        let _ = app.emit("input-status", json!({ "gameId": id, "slot": status.slot }));
    }

    // Without a process to watch (URL games with no Track process) there is
    // nothing to time, so no session is created.
    let can_track = game.track_process.is_some() || pid.is_some();
    let session_id = if can_track {
        let session_id = {
            let db = lock_db(state)?;
            game_queries::create_session(&db.conn, id, started_at, "stash")?
        };
        let _ = app.emit(
            "game-started",
            json!({ "gameId": id, "sessionId": session_id, "startedAt": started_at }),
        );

        process_watch::spawn_session(
            app.clone(),
            state.db.clone(),
            sessions.clone(),
            SessionSpec {
                game_id: id.to_string(),
                session_id,
                track_process: game.track_process.clone(),
                pid,
                started_wall: started_at,
                last_heartbeat_wall: started_at,
                launched_by: "stash".into(),
                resumed: false,
            },
        );

        // Window behaviour on launch (only meaningful when a session will
        // restore the window later).
        let behaviour = {
            let db = lock_db(state)?;
            setting_queries::all(&db.conn)
                .ok()
                .and_then(|settings| settings.get("windowOnLaunch").cloned())
                .and_then(|value| value.as_str().map(str::to_string))
                .unwrap_or_else(|| "minimizeToTray".to_string())
        };
        if let Some(window) = app.get_webview_window("main") {
            match behaviour.as_str() {
                "minimize" => {
                    let _ = window.minimize();
                }
                "doNothing" => {}
                _ => {
                    let _ = window.hide();
                }
            }
        }
        Some(session_id)
    } else {
        None
    };

    tray::rebuild(app);
    Ok(LaunchResult { session_id, pid })
}

#[tauri::command]
pub async fn launch_game(
    app: AppHandle,
    state: State<'_, AppState>,
    sessions: State<'_, Arc<SessionManager>>,
    id: String,
    args_override: Option<String>,
    input_launch_anyway: Option<bool>,
    input_anticheat_confirmed: Option<bool>,
) -> AppResult<LaunchResult> {
    launch_impl(
        &app,
        state.inner(),
        sessions.inner(),
        &id,
        args_override,
        input_launch_anyway.unwrap_or(false),
        input_anticheat_confirmed.unwrap_or(false),
    )
    .await
}

/// Entry point shared with the tray menu.
pub async fn launch_by_id(app: &AppHandle, id: &str) -> AppResult<LaunchResult> {
    let state = app.state::<AppState>();
    let sessions = app.state::<Arc<SessionManager>>();
    // Tray launches have no dialog: warn in the log (done in launch_impl)
    // and launch anyway (without Stash Input when anti-cheat is detected).
    launch_impl(app, state.inner(), sessions.inner(), id, None, true, false).await
}

#[tauri::command]
pub async fn force_quit(
    sessions: State<'_, Arc<SessionManager>>,
    id: String,
) -> AppResult<()> {
    if sessions.force_quit(&id) {
        Ok(())
    } else {
        Err(AppError::not_found("This game is not running"))
    }
}

#[tauri::command]
pub async fn close_game(
    sessions: State<'_, Arc<SessionManager>>,
    id: String,
) -> AppResult<()> {
    if sessions.close_game(&id) {
        Ok(())
    } else {
        Err(AppError::not_found("This game is not running"))
    }
}

#[tauri::command]
pub async fn list_processes() -> AppResult<Vec<ProcessInfo>> {
    Ok(crate::services::process::list_processes())
}

#[tauri::command]
pub async fn get_playtime_stats(
    state: State<'_, AppState>,
    id: String,
) -> AppResult<crate::db::playtime::PlaytimeStats> {
    let db = lock_db(&state)?;
    session_queries::stats(&db.conn, &id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rom_placeholder_is_replaced_where_it_appears() {
        assert_eq!(
            rom_launch_args(&["-L".into(), "{rom}".into(), "-f".into()], r"C:\Roms\ct.sfc"),
            vec!["-L", r"C:\Roms\ct.sfc", "-f"]
        );
    }

    #[test]
    fn rom_path_is_appended_without_placeholder() {
        assert_eq!(
            rom_launch_args(&["-f".into()], r"C:\Roms\ct.sfc"),
            vec!["-f", r"C:\Roms\ct.sfc"]
        );
        assert_eq!(
            rom_launch_args(&[], r"C:\Roms\ct.sfc"),
            vec![r"C:\Roms\ct.sfc"]
        );
    }
}
