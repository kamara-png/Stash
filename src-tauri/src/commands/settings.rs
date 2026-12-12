use std::collections::HashMap;

use serde_json::Value;
use tauri::{AppHandle, State};
use tauri_plugin_autostart::ManagerExt;

use crate::db::settings as setting_queries;
use crate::error::{AppError, AppResult};
use crate::AppState;

#[tauri::command]
pub async fn get_settings(state: State<'_, AppState>) -> AppResult<HashMap<String, Value>> {
    let db = state
        .db
        .lock()
        .map_err(|_| AppError::internal("database lock is poisoned"))?;
    let mut settings = setting_queries::defaults();
    settings.extend(setting_queries::all(&db.conn)?);
    Ok(settings)
}

#[tauri::command]
pub async fn update_settings(
    app: AppHandle,
    state: State<'_, AppState>,
    patch: HashMap<String, Value>,
) -> AppResult<()> {
    {
        let mut db = state
            .db
            .lock()
            .map_err(|_| AppError::internal("database lock is poisoned"))?;
        setting_queries::set_many(&mut db.conn, &patch)?;
    }

    // "Start with Windows" is the only setting with a side effect outside the
    // database: it registers or removes the login entry.
    if let Some(value) = patch.get("startWithWindows").and_then(Value::as_bool) {
        let manager = app.autolaunch();
        let result = if value {
            manager.enable()
        } else {
            manager.disable()
        };
        if let Err(error) = result {
            tracing::warn!(%error, "could not update the startup entry");
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn get_app_version() -> AppResult<String> {
    Ok(env!("CARGO_PKG_VERSION").to_string())
}
