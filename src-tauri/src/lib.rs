pub mod commands;
pub mod db;
pub mod error;
pub mod logging;
pub mod models;
pub mod services;

use std::fs;
use std::sync::Mutex;

use tauri::Manager;

use crate::error::AppResult;

pub struct AppState {
    pub db: Mutex<db::Db>,
    pub data_dir: std::path::PathBuf,
}

pub fn run() -> AppResult<()> {
    tauri::Builder::default()
        // Only one Stash may run. A second launch focuses the existing window.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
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
            let database = db::open(&data_dir)?;
            app.manage(AppState {
                db: Mutex::new(database),
                data_dir,
            });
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
            commands::settings::get_settings,
            commands::settings::update_settings,
            commands::settings::get_app_version,
        ])
        .run(tauri::generate_context!())?;

    Ok(())
}
