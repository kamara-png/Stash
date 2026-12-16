//! Library scanning: find games already on the PC (a folder, Steam libraries,
//! Epic manifests) and offer them as DetectedGame candidates for review.
//! Nothing is added here — the frontend shows the list and adds on confirm.

use std::collections::HashSet;
use std::path::{Path, PathBuf};

use crate::error::{AppError, AppResult};
use crate::models::DetectedGame;
use crate::services::shortcut;
use crate::services::title::suggest_title;

const SKIP_EXE_STEMS: &[&str] = &[
    "uninstall", "unins000", "uninst", "setup", "install", "installer",
    "update", "updater", "crashpad_handler", "unitycrashhandler",
    "vcredist_x64", "vcredist_x86", "dxsetup", "vc_redist.x64", "vc_redist.x86",
    "microsoftedgeupdate", "googleupdatecore", "steamservice",
];
const SKIP_DIRS: &[&str] = &[".git", "node_modules", "__pycache__"];
const MAX_RESULTS: usize = 1000;

fn is_skip_dir(name: &str) -> bool {
    let lower = name.to_lowercase();
    SKIP_DIRS.contains(&lower.as_str())
        || lower.contains("redistributable")
        || lower == "redist"
        || lower.contains("_redist")
}

fn detected_exe(path: &Path, source: &str) -> DetectedGame {
    DetectedGame {
        title: suggest_title(&path.to_string_lossy()),
        launch_type: "exe".into(),
        exe_path: Some(path.to_string_lossy().into_owned()),
        launch_url: None,
        working_dir: path.parent().map(|p| p.to_string_lossy().into_owned()),
        launch_args: None,
        steam_app_id: None,
        source: source.to_string(),
    }
}

pub fn scan_folder(root: &Path) -> AppResult<Vec<DetectedGame>> {
    if !root.is_dir() {
        return Err(AppError::invalid("Choose an existing folder to scan"));
    }
    let mut out = Vec::new();
    let mut stack: Vec<(PathBuf, usize)> = vec![(root.to_path_buf(), 0)];
    while let Some((dir, depth)) = stack.pop() {
        if depth > 8 || out.len() >= MAX_RESULTS {
            continue;
        }
        let entries = match std::fs::read_dir(&dir) { Ok(e) => e, Err(_) => continue };
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() {
                let name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
                if !is_skip_dir(&name) {
                    stack.push((path, depth + 1));
                }
                continue;
            }
            let ext = path.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
            match ext.as_str() {
                "exe" => {
                    let stem = path.file_stem().map(|s| s.to_string_lossy().to_lowercase()).unwrap_or_default();
                    if !SKIP_EXE_STEMS.contains(&stem.replace('.', "").as_str())
                        && !SKIP_EXE_STEMS.contains(&stem.as_str())
                    {
                        out.push(detected_exe(&path, "Folder"));
                    }
                }
                "lnk" | "url" => {
                    if let Ok(info) = shortcut::resolve(&path) {
                        out.push(DetectedGame {
                            title: info.title,
                            launch_type: info.launch_type,
                            exe_path: info.exe_path,
                            launch_url: info.launch_url,
                            working_dir: info.working_dir,
                            launch_args: info.launch_args,
                            steam_app_id: None,
                            source: "Folder".into(),
                        });
                    }
                }
                _ => {}
            }
            if out.len() >= MAX_RESULTS { break; }
        }
    }
    out.sort_by_key(|a| a.title.to_lowercase());
    out.dedup_by(|a, b| a.exe_path == b.exe_path && a.launch_url == b.launch_url && a.title == b.title);
    Ok(out)
}

/// All quoted strings on a line, e.g. `"path"  "D:\\Steam"`.
fn quoted(line: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut current = String::new();
    let mut in_quotes = false;
    let mut escaped = false;
    for ch in line.chars() {
        if escaped { current.push(ch); escaped = false; continue; }
        match ch {
            '\\' if in_quotes => escaped = true,
            '"' => {
                if in_quotes { out.push(std::mem::take(&mut current)); }
                in_quotes = !in_quotes;
            }
            _ if in_quotes => current.push(ch),
            _ => {}
        }
    }
    out
}

fn vdf_value(text: &str, key: &str) -> Option<String> {
    text.lines().find_map(|line| {
        let parts = quoted(line);
        if parts.len() >= 2 && parts[0].eq_ignore_ascii_case(key) {
            Some(parts[1].clone())
        } else { None }
    })
}

fn steam_roots() -> Vec<PathBuf> {
    let mut roots: Vec<PathBuf> = Vec::new();
    for var in ["ProgramFiles(x86)", "ProgramFiles"] {
        if let Ok(base) = std::env::var(var) {
            roots.push(PathBuf::from(base).join("Steam"));
        }
    }
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        roots.push(PathBuf::from(local).join("Steam"));
    }
    roots.retain(|p| p.join("steamapps").is_dir());
    roots.dedup();
    roots
}

pub fn scan_steam() -> AppResult<Vec<DetectedGame>> {
    let mut libraries: Vec<PathBuf> = Vec::new();
    let mut seen = HashSet::new();
    for root in steam_roots() {
        if seen.insert(root.clone()) { libraries.push(root.clone()); }
        let vdf = root.join("steamapps").join("libraryfolders.vdf");
        if let Ok(text) = std::fs::read_to_string(&vdf) {
            for line in text.lines() {
                let parts = quoted(line);
                if parts.len() >= 2 && parts[0].eq_ignore_ascii_case("path") {
                    let path = PathBuf::from(&parts[1]);
                    if path.join("steamapps").is_dir() && seen.insert(path.clone()) {
                        libraries.push(path);
                    }
                }
            }
        }
    }
    if libraries.is_empty() {
        return Err(AppError::not_found("Steam was not found on this PC"));
    }
    let mut out = Vec::new();
    for lib in libraries {
        let apps = lib.join("steamapps");
        let Ok(entries) = std::fs::read_dir(&apps) else { continue };
        for entry in entries.flatten() {
            let path = entry.path();
            let name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
            if !name.starts_with("appmanifest_") || !name.ends_with(".acf") { continue; }
            let Ok(text) = std::fs::read_to_string(&path) else { continue };
            let (Some(title), Some(appid)) = (vdf_value(&text, "name"), vdf_value(&text, "appid")) else { continue };
            let app_id: i64 = appid.parse().unwrap_or_default();
            if app_id == 0 || title.trim().is_empty() { continue; }
            let working = vdf_value(&text, "installdir")
                .map(|dir| apps.join("common").join(dir));
            out.push(DetectedGame {
                title: title.trim().to_string(),
                launch_type: "url".into(),
                exe_path: None,
                launch_url: Some(format!("steam://rungameid/{app_id}")),
                working_dir: working.map(|p| p.to_string_lossy().into_owned()),
                launch_args: None,
                steam_app_id: Some(app_id),
                source: "Steam".into(),
            });
        }
    }
    out.sort_by_key(|a| a.title.to_lowercase());
    out.dedup_by(|a, b| a.launch_url == b.launch_url);
    Ok(out)
}

pub fn scan_epic() -> AppResult<Vec<DetectedGame>> {
    let program_data = std::env::var("PROGRAMDATA").unwrap_or_else(|_| r"C:\ProgramData".into());
    let manifests = PathBuf::from(program_data)
        .join("Epic").join("EpicGamesLauncher").join("Data").join("Manifests");
    let entries = std::fs::read_dir(&manifests)
        .map_err(|_| AppError::not_found("Epic Games Launcher manifests were not found"))?;
    let mut out = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if path.extension().map(|e| e.to_string_lossy().to_lowercase()).as_deref() != Some("item") {
            continue;
        }
        let Ok(text) = std::fs::read_to_string(&path) else { continue };
        let Ok(value) = serde_json::from_str::<serde_json::Value>(&text) else { continue };
        let get = |k: &str| value.get(k).and_then(|v| v.as_str()).unwrap_or_default().to_string();
        let (title, exe, install) = (get("DisplayName"), get("LaunchExecutable"), get("InstallLocation"));
        if title.is_empty() || exe.is_empty() || install.is_empty() { continue; }
        let exe_path = PathBuf::from(&install).join(&exe);
        if !exe_path.is_file() { continue; }
        out.push(DetectedGame {
            title,
            launch_type: "exe".into(),
            exe_path: Some(exe_path.to_string_lossy().into_owned()),
            launch_url: None,
            working_dir: Some(install),
            launch_args: None,
            steam_app_id: None,
            source: "Epic".into(),
        });
    }
    out.sort_by_key(|a| a.title.to_lowercase());
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn vdf_values_parse() {
        let text = "\"appid\"\t\t\"620\"\n\"name\"\t\t\"Portal 2\"\n\"path\"\t\t\"D:\\\\SteamLibrary\"";
        assert_eq!(vdf_value(text, "appid").as_deref(), Some("620"));
        assert_eq!(vdf_value(text, "name").as_deref(), Some("Portal 2"));
        assert_eq!(vdf_value(text, "path").as_deref(), Some(r"D:\SteamLibrary"));
    }
}
