use std::collections::HashSet;
use std::sync::Arc;

use tauri::State;

use crate::error::{AppError, AppResult};
use crate::services::input::manager::{InputPreflight, InputStatus};
use crate::services::input::profile::{parse_or_default, InputProfile};
use crate::services::input::InputManager;
use crate::AppState;

fn lock_db(state: &AppState) -> AppResult<std::sync::MutexGuard<'_, crate::db::Db>> {
    state
        .db
        .lock()
        .map_err(|_| AppError::internal("database lock is poisoned"))
}

#[tauri::command]
pub fn input_status(manager: State<'_, Arc<InputManager>>) -> AppResult<InputStatus> {
    Ok(manager.status(&[]))
}

/// Before launching a Stash Input game: which XInput slots hold a physical
/// pad (ours excluded), plus anti-cheat detection for this game. The UI
/// warns about both and offers Recheck / Launch anyway / Confirm.
#[tauri::command]
pub async fn input_preflight(
    manager: State<'_, Arc<InputManager>>,
    state: State<'_, AppState>,
    game_id: String,
) -> AppResult<InputPreflight> {
    let mut preflight = manager.preflight();
    let game = {
        let db = lock_db(&state)?;
        crate::db::games::get(&db.conn, &game_id)?
    };
    let now = crate::db::games::now_secs();
    let (detected, detail) =
        crate::services::anticheat::is_anticheat_game(&state.http, &game, now).await;
    if (detected || game.anticheat_checked_at.is_none())
        && let Ok(db) = state.db.lock() {
            let _ = crate::services::anticheat::persist(
                &db.conn,
                &game_id,
                detected,
                detail.as_deref(),
                now,
            );
        }
    preflight.anticheat_detected = detected;
    preflight.anticheat_detail = detail;
    preflight.anticheat_unknown = !detected;
    Ok(preflight)
}

#[tauri::command]
pub fn input_get_profile(state: State<'_, AppState>, game_id: String) -> AppResult<InputProfile> {
    let db = lock_db(&state)?;
    let game = crate::db::games::get(&db.conn, &game_id)?;
    Ok(parse_or_default(game.input_profile.as_deref()))
}

#[tauri::command]
pub fn input_set_profile(
    state: State<'_, AppState>,
    game_id: String,
    profile: InputProfile,
) -> AppResult<InputProfile> {
    let clean = profile.sanitized();
    let json = serde_json::to_string(&clean)
        .map_err(|e| AppError::internal(format!("profile serialise failed: {e}")))?;
    let mut db = lock_db(&state)?;
    let patch = crate::models::GamePatch {
        input_profile: Some(json),
        ..Default::default()
    };
    crate::db::games::update(&mut db.conn, &game_id, &patch)?;
    Ok(clean)
}

/// hardwaretester.com test mode: capture without the game-focus rule.
#[tauri::command]
pub fn input_start_test(manager: State<'_, Arc<InputManager>>) -> AppResult<InputStatus> {
    manager
        .start(
            "__test__",
            InputProfile::default_profile().sanitized(),
            HashSet::new(),
            true,
        )
        .map_err(AppError::internal)
}

#[tauri::command]
pub fn input_stop(manager: State<'_, Arc<InputManager>>) -> AppResult<()> {
    manager.stop_game("");
    Ok(())
}

/// Run the bundled usbip-win2 installer (shipped inside the Stash installer)
/// elevated. Only ever called from the Controls install button: the user
/// sees the administrator prompt and can cancel it; nothing is silent.
#[tauri::command]
pub fn input_install_usbip(app: tauri::AppHandle) -> AppResult<()> {
    use tauri::Manager;
    let mut dirs: Vec<std::path::PathBuf> = Vec::new();
    if let Ok(resource_dir) = app.path().resource_dir() {
        dirs.push(resource_dir);
    }
    if let Ok(exe) = std::env::current_exe()
        && let Some(dir) = exe.parent() {
            dirs.push(dir.to_path_buf());
            dirs.push(dir.join("..").join("..").join("resources"));
            dirs.push(dir.join("..").join("resources"));
        }
    let Some(installer) = crate::services::input::pad::bundled_usbip_installer(&dirs) else {
        return Err(AppError::internal(
            "The bundled usbip-win2 installer wasn't found next to Stash. \
             Reinstall Stash to restore it, or install usbip-win2 from \
             github.com/vadimgrn/usbip-win2 (as administrator).",
        ));
    };
    crate::services::input::pad::launch_usbip_installer(&installer).map_err(|e| {
        tracing::warn!(error = %e, installer = %installer.display(), "usbip-win2 install launch failed");
        AppError::internal(e)
    })
}

#[tauri::command]
pub fn input_detect_pads(manager: State<'_, Arc<InputManager>>) -> AppResult<Vec<String>> {
    if let Some(shared) = manager.physical_shared() {
        return Ok(shared.devices.lock().map(|d| d.clone()).unwrap_or_default());
    }
    // One-shot enumeration when no runtime is active.
    let (tx, rx) = std::sync::mpsc::channel::<Vec<String>>();
    std::thread::spawn(move || {
        let names = gilrs::Gilrs::new()
            .map(|g| g.gamepads().map(|(_, pad)| pad.name().to_string()).collect())
            .unwrap_or_default();
        let _ = tx.send(names);
    });
    Ok(rx.recv_timeout(std::time::Duration::from_secs(3)).unwrap_or_default())
}

/// Guided-mapping capture: arm, then poll until the user presses a pad button.
#[tauri::command]
pub fn input_pad_capture_start(
    manager: State<'_, Arc<InputManager>>,
    device: String,
) -> AppResult<()> {
    let shared = manager
        .physical_shared()
        .ok_or_else(|| AppError::invalid("Start Stash Input (test mode or a game) with a physical pad mode on, then capture"))?;
    if let Ok(mut slot) = shared.capture_for.lock() {
        *slot = Some(device);
    }
    if let Ok(mut slot) = shared.captured.lock() {
        *slot = None;
    }
    Ok(())
}

#[tauri::command]
pub fn input_pad_capture_poll(manager: State<'_, Arc<InputManager>>) -> AppResult<Option<String>> {
    let Some(shared) = manager.physical_shared() else {
        return Ok(None);
    };
    Ok(shared.captured.lock().ok().and_then(|c| c.clone()))
}

#[tauri::command]
pub fn input_hidhide_cloak(
    manager: State<'_, Arc<InputManager>>,
    device_paths: Vec<String>,
) -> AppResult<()> {
    manager.cloak(&device_paths).map_err(AppError::invalid)
}

#[tauri::command]
pub fn input_hidhide_restore(manager: State<'_, Arc<InputManager>>) -> AppResult<()> {
    manager.restore_cloaked();
    Ok(())
}
