pub mod commands;
pub mod db;
pub mod error;
pub mod logging;
pub mod models;
pub mod services;

use std::fs;
use std::sync::{Arc, Mutex};

use tauri::Manager;

use crate::error::AppResult;
use crate::services::process_watch::SessionManager;

pub struct AppState {
    pub db: Arc<Mutex<db::Db>>,
    pub data_dir: std::path::PathBuf,
}

pub fn run() -> AppResult<()> {
    tauri::Builder::default()
        // Only one Stash may run. A second launch focuses the existing window.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .setup(|app| {
            let data_dir = app.path().app_data_dir()?;
            fs::create_dir_all(data_dir.join("artwork"))?;
            fs::create_dir_all(data_dir.join("backups"))?;
            logging::init(&data_dir.join("logs"))?;

            let database = Arc::new(Mutex::new(db::open(&data_dir)?));
            let sessions = Arc::new(SessionManager::default());

            // Recover play sessions left open by a crash or power loss.
            services::process_watch::repair_on_startup(
                &app.handle().clone(),
                &database,
                &sessions,
            );
            // Optional: record games started outside Stash.
            services::process_watch::spawn_outside_tracker(
                app.handle().clone(),
                database.clone(),
                sessions.clone(),
            );

            app.manage(AppState {
                db: database,
                data_dir,
            });
            app.manage(sessions);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::games::list_games,
            commands::games::get_game,
            commands::games::add_game,
            commands::games::update_game,
            commands::games::remove_game,
            commands::games::set_favorite,
            commands::games::set_hidden,
            commands::games::resolve_shortcut,
            commands::games::suggest_title,
            commands::games::open_install_folder,
            commands::launch::launch_game,
            commands::launch::force_quit,
            commands::launch::running_games,
            commands::launch::list_processes,
            commands::launch::get_playtime_stats,
            commands::settings::get_settings,
            commands::settings::update_settings,
            commands::settings::get_app_version,
        ])
        .run(tauri::generate_context!())?;

    Ok(())
}
