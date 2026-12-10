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
use crate::services::metadata_queue::MetadataQueue;
use crate::services::process_watch::SessionManager;

pub struct AppState {
    pub db: Arc<Mutex<db::Db>>,
    pub data_dir: std::path::PathBuf,
    pub http: reqwest::Client,
}

pub fn run() -> AppResult<()> {
    // reqwest/rustls is compiled with no default crypto provider, so pick ring.
    // ring is used instead of aws-lc-rs because the latter needs CMake and NASM
    // on Windows; ring builds with the MSVC toolchain alone.
    #[allow(deprecated)]
    rustls::crypto::ring::default_provider()
        .install_default()
        .ok();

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
            let http = reqwest::Client::builder()
                .timeout(std::time::Duration::from_secs(15))
                .user_agent("Stash/0.1.0")
                .build()
                .map_err(|error| {
                    error::AppError::internal(format!("Could not create HTTP client: {error}"))
                })?;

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
                http,
            });
            app.manage(sessions);
            app.manage(MetadataQueue::new());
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
            commands::artwork::sgdb_search,
            commands::artwork::refresh_metadata,
            commands::artwork::fix_missing_artwork,
            commands::artwork::list_artwork_options,
            commands::artwork::set_artwork,
            commands::artwork::reset_artwork,
            commands::artwork::set_sgdb_key,
            commands::artwork::test_sgdb_key,
            commands::artwork::sgdb_key_status,
            commands::settings::get_settings,
            commands::settings::update_settings,
            commands::settings::get_app_version,
        ])
        .run(tauri::generate_context!())?;

    Ok(())
}
