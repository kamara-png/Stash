use tauri::Manager;

use crate::error::{AppError, AppResult};
use crate::services::runtimes::{self, RuntimeKind, RuntimeStatus};

fn resource_dirs(app: &tauri::AppHandle) -> Vec<std::path::PathBuf> {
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
    dirs
}

/// Which game runtimes are installed on this PC and which installers Stash
/// bundles, for the Settings → Game runtimes section.
#[tauri::command]
pub fn runtime_status(app: tauri::AppHandle) -> RuntimeStatus {
    runtimes::status(&resource_dirs(&app))
}

/// Run one bundled Microsoft runtime installer elevated. Only ever called
/// from the Settings install button for the clicked runtime: the user sees
/// the administrator prompt and can cancel it; nothing is silent, and GPU
/// drivers are never touched (Windows Update / vendor apps own those).
#[tauri::command]
pub fn runtime_install(app: tauri::AppHandle, kind: String) -> AppResult<()> {
    let Some(kind) = RuntimeKind::parse(&kind) else {
        return Err(AppError::invalid(format!("Unknown runtime: {kind}")));
    };
    let Some(installer) = runtimes::bundled_installer(kind, &resource_dirs(&app)) else {
        return Err(AppError::internal(format!(
            "The bundled {} installer wasn't found next to Stash. \
             Reinstall Stash to restore it.",
            kind.label()
        )));
    };
    runtimes::launch_installer_elevated(&installer, kind).map_err(|e| {
        tracing::warn!(error = %e, installer = %installer.display(), "runtime install failed");
        AppError::internal(e)
    })
}
