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
use crate::services::news::{NewsContext, NewsQueue};
use crate::services::process_watch::SessionManager;

pub struct AppState {
    pub db: Arc<Mutex<db::Db>>,
    pub data_dir: std::path::PathBuf,
    pub http: reqwest::Client,
}

/// Window rect (logical x, y, w, h) covering 92% of a monitor, centered.
fn fitted_rect(mon_x: f64, mon_y: f64, mon_w: f64, mon_h: f64) -> (f64, f64, f64, f64) {
    let w = (mon_w * 0.92).min(mon_w);
    let h = (mon_h * 0.92).min(mon_h);
    (mon_x + (mon_w - w) / 2.0, mon_y + (mon_h - h) / 2.0, w, h)
}

/// Exit fullscreen and fit the window to the current monitor when the
/// restored window state is fullscreen or falls outside the monitor (stale
/// state after a resolution/scaling change). A window that already fits —
/// including a maximized one — is left untouched.
fn fit_window_to_monitor(window: &tauri::WebviewWindow) {
    use tauri::{LogicalPosition, LogicalSize, Position, Size};
    let Ok(Some(monitor)) = window.current_monitor() else {
        return;
    };
    let scale = monitor.scale_factor();
    if scale <= 0.0 || scale.is_nan() {
        return;
    }
    let mon_pos = monitor.position();
    let mon_size = monitor.size();
    let (mx, my, mw, mh) = (
        mon_pos.x as f64 / scale,
        mon_pos.y as f64 / scale,
        mon_size.width as f64 / scale,
        mon_size.height as f64 / scale,
    );
    let fullscreen = window.is_fullscreen().unwrap_or(false);
    let fits = if fullscreen {
        false
    } else {
        match (window.outer_position(), window.inner_size()) {
            (Ok(pos), Ok(size)) => {
                let (x, y, w, h) = (
                    pos.x as f64 / scale,
                    pos.y as f64 / scale,
                    size.width as f64 / scale,
                    size.height as f64 / scale,
                );
                x >= mx - 0.5 && y >= my - 0.5 && x + w <= mx + mw + 0.5 && y + h <= my + mh + 0.5
            }
            _ => true,
        }
    };
    if fits {
        return;
    }
    if fullscreen {
        let _ = window.set_fullscreen(false);
    }
    let (x, y, w, h) = fitted_rect(mx, my, mw, mh);
    let _ = window.set_size(Size::Logical(LogicalSize::new(w, h)));
    let _ = window.set_position(Position::Logical(LogicalPosition::new(x, y)));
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
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            let data_dir = app.path().app_data_dir()?;
            fs::create_dir_all(data_dir.join("artwork"))?;
            fs::create_dir_all(data_dir.join("news-images"))?;
            fs::create_dir_all(data_dir.join("screenshots"))?;
            fs::create_dir_all(data_dir.join("backups"))?;
            logging::init(&data_dir.join("logs"))?;

            let database = Arc::new(Mutex::new(db::open(&data_dir)?));

            // Legacy Spotify rows hold plaintext OAuth tokens for a removed
            // feature; purge them so they stop living in the DB and backups.
            {
                let db = database
                    .lock()
                    .map_err(|_| error::AppError::internal("database lock is poisoned"))?;
                match db::settings::purge_legacy_spotify(&db.conn) {
                    Ok(0) => {}
                    Ok(removed) => {
                        tracing::warn!(removed, "purged legacy spotify settings rows")
                    }
                    Err(error) => tracing::warn!(%error, "spotify settings purge failed"),
                }
            }
            let sessions = Arc::new(SessionManager::default());
            let http = reqwest::Client::builder()
                .timeout(std::time::Duration::from_secs(15))
                .user_agent("Stash/0.4.6")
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

            let news_queue = Arc::new(NewsQueue::new());
            services::news::spawn_scheduler(
                NewsContext {
                    app: app.handle().clone(),
                    db: database.clone(),
                    http: http.clone(),
                },
                sessions.clone(),
                news_queue.clone(),
            );

            // Daily snapshot of the database, keeping the last five.
            {
                let db = database
                    .lock()
                    .map_err(|_| error::AppError::internal("database lock is poisoned"))?;
                if let Err(error) = services::backup::backup_if_needed(&db.conn, &data_dir) {
                    tracing::warn!(%error, "database backup failed");
                }
            }

            app.manage(AppState {
                db: database.clone(),
                data_dir: data_dir.clone(),
                http,
            });
            app.manage(sessions);
            app.manage(Arc::new(services::input::InputManager::new()));
            // Restart Stash Input for sessions repair_on_startup resumed
            // (it ran before the manager existed in setup order).
            if let Some(input) = app.try_state::<Arc<services::input::InputManager>>() {
                services::process_watch::restart_input_for_resumed(&app.handle().clone(), &input);
            }
            app.manage(MetadataQueue::new());
            app.manage(news_queue);

            // Fit-to-screen guard: window-state can restore a stale
            // fullscreen/oversized rect after the display resolution or
            // scaling changed, leaving the window clamped full-screen with
            // content cut off. Only adjust when the restored window is
            // fullscreen or does not fit the current monitor.
            if let Some(window) = app.get_webview_window("main") {
                fit_window_to_monitor(&window);
            }

            services::tray::setup(&app.handle().clone())?;

            // Closing the window hides to the tray by default.
            if let Some(window) = app.get_webview_window("main") {
                let window_handle = window.clone();
                window.on_window_event(move |event| {
                    if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                        let state = window_handle.state::<AppState>();
                        let (hide, notice_shown) = state
                            .db
                            .lock()
                            .ok()
                            .and_then(|db| crate::db::settings::all(&db.conn).ok())
                            .map(|settings| {
                                (
                                    settings
                                        .get("closeHidesToTray")
                                        .and_then(serde_json::Value::as_bool)
                                        .unwrap_or(true),
                                    settings
                                        .get("trayNoticeShown")
                                        .and_then(serde_json::Value::as_bool)
                                        .unwrap_or(false),
                                )
                            })
                            .unwrap_or((true, true));

                        if hide {
                            api.prevent_close();
                            let _ = window_handle.hide();
                            if !notice_shown {
                                use tauri_plugin_dialog::DialogExt;
                                window_handle
                                    .dialog()
                                    .message("Stash keeps running in the system tray. Right-click the tray icon to quit.")
                                    .title("Stash is still running")
                                    .show(|_| {});
                                if let Ok(mut db) = state.db.lock() {
                                    let mut patch = std::collections::HashMap::new();
                                    patch.insert(
                                        "trayNoticeShown".to_string(),
                                        serde_json::Value::Bool(true),
                                    );
                                    let _ = crate::db::settings::set_many(&mut db.conn, &patch);
                                }
                            }
                        }
                    }
                });

                // Optional: open straight to the tray.
                let start_minimized = app
                    .state::<AppState>()
                    .db
                    .lock()
                    .ok()
                    .and_then(|db| crate::db::settings::all(&db.conn).ok())
                    .and_then(|settings| settings.get("startMinimized").cloned())
                    .and_then(|value| value.as_bool())
                    .unwrap_or(false);
                if start_minimized {
                    let _ = window.hide();
                }
            }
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
            commands::launch::close_game,
            commands::launch::list_processes,
            commands::launch::get_playtime_stats,
            commands::input::input_status,
            commands::input::input_preflight,
            commands::input::input_get_profile,
            commands::input::input_set_profile,
            commands::input::input_start_test,
            commands::input::input_stop,
            commands::input::input_install_usbip,
            commands::input::input_detect_pads,
            commands::input::input_pad_capture_start,
            commands::input::input_pad_capture_poll,
            commands::input::input_hidhide_cloak,
            commands::input::input_hidhide_restore,
            commands::artwork::sgdb_search,
            commands::artwork::refresh_metadata,
            commands::artwork::fix_missing_artwork,
            commands::artwork::list_artwork_options,
            commands::artwork::set_artwork,
            commands::artwork::reset_artwork,
            commands::artwork::set_sgdb_key,
            commands::artwork::test_sgdb_key,
            commands::artwork::sgdb_key_status,
            commands::news::get_news,
            commands::news::refresh_news,
            commands::news::get_news_image,
            commands::news::mark_news_read,
            commands::screenshots::sync_game_screenshots,
            commands::screenshots::list_game_screenshots,
            commands::wifi::wifi_status,
            commands::wifi::wifi_networks,
            commands::wifi::wifi_connect,
            commands::wifi::wifi_open_settings,
            commands::wifi::wifi_forget,
            commands::wifi::wifi_set_radio,
            commands::wifi::wifi_password,
            commands::wifi::wifi_open_datetime_settings,
            commands::runtimes::runtime_status,
            commands::runtimes::runtime_install,
            commands::settings::get_settings,
            commands::settings::update_settings,
            commands::settings::get_app_version,
            commands::data::export_library,
            commands::data::import_library,
            commands::data::export_bundle,
            commands::data::import_bundle,
            commands::data::open_data_folder,
            commands::data::open_logs_folder,
            commands::data::clear_news_cache,
            commands::library::list_collections,
            commands::library::create_collection,
            commands::library::set_game_collections,
            commands::library::scan_folder,
            commands::library::scan_steam,
            commands::library::scan_epic,
            commands::library::library_health,
            commands::library::backup_save,
            commands::library::system_power,
            commands::library::get_game_trailer,
            commands::library::steam_key_status,
            commands::library::set_steam_key,
            commands::library::get_game_achievements,
        ])
        .run(tauri::generate_context!())?;

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::fitted_rect;

    #[test]
    fn fitted_rect_centers_92_percent_of_the_monitor() {
        let (x, y, w, h) = fitted_rect(0.0, 0.0, 1280.0, 720.0);
        assert!((w - 1177.6).abs() < 0.01, "w={w}");
        assert!((h - 662.4).abs() < 0.01, "h={h}");
        assert!((x - 51.2).abs() < 0.01, "x={x}");
        assert!((y - 28.8).abs() < 0.01, "y={y}");

        // Offset (secondary) monitor origin is respected.
        let (x, y, w, h) = fitted_rect(1280.0, 0.0, 1920.0, 1080.0);
        assert!((x - 1356.8).abs() < 0.01, "x={x}");
        assert!((y - 43.2).abs() < 0.01, "y={y}");
        assert!((w - 1766.4).abs() < 0.01, "w={w}");
        assert!((h - 993.6).abs() < 0.01, "h={h}");
    }
}
