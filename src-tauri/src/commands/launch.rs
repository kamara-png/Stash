use std::path::Path;

use serde::Serialize;
use serde_json::json;
use tauri::{AppHandle, Emitter, State};

use crate::db::games as game_queries;
use crate::error::{AppError, AppResult};
use crate::services::args::split_args;
use crate::services::launcher::launch_exe;
use crate::AppState;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LaunchResult {
    pub session_id: i64,
    pub pid: Option<u32>,
}

#[tauri::command]
pub async fn launch_game(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> AppResult<LaunchResult> {
    let game = {
        let db = state
            .db
            .lock()
            .map_err(|_| AppError::internal("database lock is poisoned"))?;
        game_queries::get(&db.conn, &id)?
    };

    let started_at = game_queries::now_secs();

    let pid = match game.launch_type.as_str() {
        "url" => {
            let url = game
                .launch_url
                .as_deref()
                .ok_or_else(|| AppError::invalid("This game has no launch URL"))?;
            tauri_plugin_opener::open_url(url, None::<&str>)
                .map_err(|error| AppError::internal(format!("Could not open launcher URL: {error}")))?;
            None
        }
        "exe" => {
            let exe = Path::new(
                game.exe_path
                    .as_deref()
                    .ok_or_else(|| AppError::invalid("This game has no executable path"))?,
            );
            if !exe.is_file() {
                return Err(AppError::not_found("The game executable no longer exists"));
            }
            let working_dir = game.working_dir.as_deref().map(Path::new);
            let args = split_args(game.launch_args.as_deref().unwrap_or_default());
            launch_exe(exe, working_dir, &args, game.run_as_admin)?
        }
        other => return Err(AppError::invalid(format!("Unsupported launch type: {other}"))),
    };

    let session_id = {
        let db = state
            .db
            .lock()
            .map_err(|_| AppError::internal("database lock is poisoned"))?;
        game_queries::create_session(&db.conn, &id, started_at, "stash")?
    };

    if let Err(error) = app.emit(
        "game-started",
        json!({
            "gameId": id,
            "sessionId": session_id,
            "startedAt": started_at,
        }),
    ) {
        tracing::warn!(%error, "could not emit game-started event");
    }

    Ok(LaunchResult { session_id, pid })
}
