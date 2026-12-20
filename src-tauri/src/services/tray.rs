//! System tray icon and its menu.
//!
//! The recent-games entries are rebuilt whenever play history changes, since
//! Tauri menus are static once attached.

use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager};
use tauri_plugin_opener::OpenerExt;



const TRAY_ID: &str = "main-tray";

pub fn setup(app: &AppHandle) -> tauri::Result<()> {
    let menu = build_menu(app)?;

    TrayIconBuilder::with_id(TRAY_ID)
        .icon(
            app.default_window_icon()
                .cloned()
                .ok_or_else(|| tauri::Error::AssetNotFound("default window icon".into()))?,
        )
        .tooltip("Stash")
        .menu(&menu)
        // Left click toggles the window; the menu is on right click.
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| {
            let id = event.id().as_ref().to_string();
            if let Some(game_id) = id.strip_prefix("launch:") {
                let app = app.clone();
                let game_id = game_id.to_string();
                tauri::async_runtime::spawn(async move {
                    if let Err(error) =
                        crate::commands::launch::launch_by_id(&app, &game_id).await
                    {
                        tracing::warn!(%error, "tray launch failed");
                    }
                });
                return;
            }
            match id.as_str() {
                "open" => show_window(app),
                "big-picture" => {
                    show_window(app);
                    if let Err(error) = tauri::Emitter::emit(app, "big-picture-requested", ()) {
                        tracing::warn!(%error, "could not request Big Picture");
                    }
                }
                "quit" => {
                    // Tear down Stash Input (zero pad, unhook keys, restore
                    // HidHide) before exiting, or cloaks/keys leak OS-wide.
                    if let Some(input) =
                        app.try_state::<std::sync::Arc<crate::services::input::InputManager>>()
                    {
                        input.stop_game("");
                    }
                    app.exit(0);
                }
                _ => {}
            }
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                toggle_window(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}

fn build_menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let open = MenuItem::with_id(app, "open", "Open Stash", true, None::<&str>)?;
    let big_picture =
        MenuItem::with_id(app, "big-picture", "Big Picture mode", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let separator = PredefinedMenuItem::separator(app)?;

    let mut items: Vec<Box<dyn tauri::menu::IsMenuItem<tauri::Wry>>> =
        vec![Box::new(open), Box::new(separator.clone())];

    let recents = recent_games(app);
    if !recents.is_empty() {
        for (id, title) in recents {
            let label = MenuItem::with_id(
                app,
                format!("launch:{id}"),
                truncate(&title, 40),
                true,
                None::<&str>,
            )?;
            items.push(Box::new(label));
        }
        items.push(Box::new(separator.clone()));
    }
    items.push(Box::new(big_picture));
    items.push(Box::new(quit));

    let refs: Vec<&dyn tauri::menu::IsMenuItem<tauri::Wry>> =
        items.iter().map(|item| item.as_ref()).collect();
    Menu::with_items(app, &refs)
}

fn truncate(text: &str, max: usize) -> String {
    if text.chars().count() <= max {
        return text.to_string();
    }
    let prefix: String = text.chars().take(max - 1).collect();
    format!("{prefix}…")
}

fn recent_games(app: &AppHandle) -> Vec<(String, String)> {
    let state = app.state::<crate::AppState>();
    let Ok(db) = state.db.lock() else {
        return Vec::new();
    };
    let mut stmt = match db.conn.prepare(
        "SELECT id, title FROM games
         WHERE last_played_at IS NOT NULL
         ORDER BY last_played_at DESC LIMIT 5",
    ) {
        Ok(stmt) => stmt,
        Err(_) => return Vec::new(),
    };
    stmt.query_map([], |row| Ok((row.get(0)?, row.get(1)?)))
        .map(|rows| rows.filter_map(Result::ok).collect())
        .unwrap_or_default()
}

/// Recreate the tray menu (recent games change after every session).
pub fn rebuild(app: &AppHandle) {
    let Some(tray) = app.tray_by_id(TRAY_ID) else {
        return;
    };
    match build_menu(app) {
        Ok(menu) => {
            if let Err(error) = tray.set_menu(Some(menu)) {
                tracing::warn!(%error, "could not update the tray menu");
            }
        }
        Err(error) => tracing::warn!(%error, "could not build the tray menu"),
    }
}

fn show_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

fn toggle_window(app: &AppHandle) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    match window.is_visible() {
        Ok(true) => {
            let _ = window.hide();
        }
        _ => show_window(app),
    }
}

/// Used by the Data section: reveal a folder in Explorer.
pub fn open_folder(app: &AppHandle, folder: &std::path::Path) -> Result<(), String> {
    app.opener()
        .open_path(folder.to_string_lossy(), None::<&str>)
        .map_err(|error| error.to_string())
}
