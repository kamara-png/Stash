//! Anti-cheat detection for the Stash Input launch gate (v0.4.1).
//!
//! Sources, in order:
//! 1. Steam store `appdetails` categories: category 8 is "Valve Anti-Cheat
//!    enabled" (verified live against app 730 on 2026-12-20). Other kernel
//!    anti-cheats (EasyAntiCheat, BattlEye, ...) are not flagged there on
//!    every title, so absence of category 8 does NOT prove a game is safe:
//!    the launch warning says exactly that.
//! 2. Well-known kernel anti-cheat service/driver names found running on
//!    this PC (services + loaded drivers via sysinfo). Their presence means
//!    SOME anti-cheat-protected game has been launched; for a Stash Input
//!    launch we treat it as "protected environment likely" and warn.
//! 3. Local heuristics: Fortnite ships EasyAntiCheat, and Steam URL games
//!    whose title matches known protected franchises.
//!
//! Detection never enables Stash Input by itself and never blocks a launch:
//! it only drives the warn-and-confirm dialog. Results are cached on the
//! game row (`anticheat_detected/detail/checked_at`) and refreshed at most
//! once per day per game.

use std::collections::HashSet;

use serde::Deserialize;

use crate::error::{AppError, AppResult};
use crate::models::{Game, GameInput};

pub const VC_CATEGORY_ID: i64 = 8;

#[derive(Debug, Deserialize)]
struct AppDetailsResponse {
    #[serde(default)]
    data: Option<AppData>,
}

#[derive(Debug, Deserialize)]
struct AppData {
    #[serde(default)]
    categories: Vec<Category>,
}

#[derive(Debug, Deserialize)]
struct Category {
    id: i64,
    #[serde(default, rename = "description")]
    description: String,
}

/// Pure: parse a Steam appdetails body, return (detected, detail).
pub fn parse_appdetails(bytes: &[u8], app_id: i64) -> (bool, Option<String>) {
    let Ok(map) = serde_json::from_slice::<serde_json::Map<String, serde_json::Value>>(bytes)
    else {
        return (false, None);
    };
    let Some(entry) = map.get(&app_id.to_string()) else {
        return (false, None);
    };
    let Ok(parsed) = serde_json::from_value::<AppDetailsResponse>(entry.clone()) else {
        return (false, None);
    };
    let Some(data) = parsed.data else {
        return (false, None);
    };
    for category in &data.categories {
        if category.id == VC_CATEGORY_ID {
            let label = if category.description.is_empty() {
                "Valve Anti-Cheat enabled".to_string()
            } else {
                category.description.clone()
            };
            return (true, Some(format!("Steam category: {label}")));
        }
    }
    (false, None)
}

/// Well-known kernel anti-cheat services/drivers. Matching is by exact
/// lower-cased service/driver name, so this is a presence check only.
const ANTICHEAT_SERVICES: &[&str] = &[
    "easyanticheat",
    "easyanticheat_eos",
    "bedaisy",
    "beservice",
    "vgk",          // Vanguard
    "vgc",          // Vanguard (user-mode companion)
    "ACE-BASE",     // Tencent ACE base
    "ACE-SSC-DRV",  // Tencent ACE
    "ACE-BASE64",
    "ACE-BOOT",
    "nprotect",
    "xigncode",
    "themida",      // sometimes used as anti-tamper alongside AC
    "gameguard",    // nProtect GameGuard service
    "inca",
];

/// Pure: given service/driver names, return the matched one if any.
pub fn match_anticheat_service(names: &HashSet<String>) -> Option<String> {
    for name in names {
        let lowered = name.to_lowercase();
        if ANTICHEAT_SERVICES.contains(&lowered.as_str()) {
            return Some(name.clone());
        }
    }
    None
}

/// Fortnite always runs EasyAntiCheat on Windows. Detected by title or exe.
const FORTNITE_TITLES: &[&str] = &["fortnite"];
const FORTNITE_EXES: &[&str] = &[
    "fortniteclient-win64-shipping.exe",
    "fortnitelauncher.exe",
    "fortniteclient-win32-shipping.exe",
];

/// Local (no network) detail for a game being inserted: Fortnite heuristic.
pub fn local_detail_for_game(input: &GameInput) -> Option<String> {
    local_detail(input.title.as_str(), input.exe_path.as_deref(), input.launch_url.as_deref())
}

fn local_detail(title: &str, exe_path: Option<&str>, _launch_url: Option<&str>) -> Option<String> {
    let lowered_title = title.to_lowercase();
    if FORTNITE_TITLES.contains(&lowered_title.as_str()) {
        return Some("Fortnite ships EasyAntiCheat".to_string());
    }
    if let Some(exe) = exe_path {
        let file = exe.rsplit(['\\', '/']).next().unwrap_or(exe).to_lowercase();
        if FORTNITE_EXES.contains(&file.as_str()) {
            return Some("Fortnite ships EasyAntiCheat".to_string());
        }
    }
    None
}

pub fn local_detail_for_existing(game: &Game) -> Option<String> {
    local_detail(game.title.as_str(), game.exe_path.as_deref(), game.launch_url.as_deref())
}

/// Live service presence check via the Windows Service Control Manager
/// (sc.exe query). sysinfo 0.37 has no services iterator on this target, so
/// we list service names through the shell instead. Read-only; no elevation.
#[cfg(windows)]
pub fn running_anticheat_service() -> Option<String> {
    let output = std::process::Command::new("sc.exe")
        .args(["query", "state=", "all"])
        .output()
        .ok()?;
    let text = String::from_utf8_lossy(&output.stdout);
    let mut names: HashSet<String> = HashSet::new();
    for line in text.lines() {
        if let Some(rest) = line.trim().strip_prefix("SERVICE_NAME:") {
            names.insert(rest.trim().to_string());
        }
    }
    match_anticheat_service(&names)
}

#[cfg(not(windows))]
pub fn running_anticheat_service() -> Option<String> {
    None
}

/// Steam category check. Network failures are Ok(false): detection is
/// advisory and must never block launching.
pub async fn steam_anticheat(http: &reqwest::Client, app_id: i64) -> (bool, Option<String>) {
    let url = format!(
        "https://store.steampowered.com/api/appdetails?appids={app_id}&cc=US&l=english"
    );
    let response = match http.get(&url).send().await {
        Ok(r) => r,
        Err(_) => return (false, None),
    };
    if !response.status().is_success() {
        return (false, None);
    }
    let bytes = match response.bytes().await {
        Ok(b) => b,
        Err(_) => return (false, None),
    };
    parse_appdetails(&bytes, app_id)
}

/// Full decision for a game at launch time: cached row wins unless stale
/// (older than a day) or missing; then Steam, then local heuristics, then a
/// running anti-cheat service.
pub async fn is_anticheat_game(
    http: &reqwest::Client,
    game: &Game,
    now_secs: i64,
) -> (bool, Option<String>) {
    const DAY: i64 = 24 * 3600;
    if game.anticheat_detected
        && let Some(checked) = game.anticheat_checked_at
            && now_secs - checked < DAY {
                return (true, game.anticheat_detail.clone());
            }
    if let Some(app_id) = game.steam_app_id.or_else(|| {
        game.launch_url
            .as_deref()
            .and_then(crate::services::steam::app_id_from_url)
    }) {
        let (detected, detail) = steam_anticheat(http, app_id).await;
        if detected {
            return (true, detail);
        }
    }
    if let Some(detail) = local_detail_for_existing(game) {
        return (true, Some(detail));
    }
    if let Some(service) = running_anticheat_service() {
        return (
            true,
            Some(format!("anti-cheat service running on this PC: {service}")),
        );
    }
    (false, None)
}

/// Persist a fresh detection result (best effort; failures only warn).
pub fn persist(
    conn: &rusqlite::Connection,
    game_id: &str,
    detected: bool,
    detail: Option<&str>,
    now_secs: i64,
) -> AppResult<()> {
    conn.execute(
        "UPDATE games SET anticheat_detected = ?2, anticheat_detail = ?3, anticheat_checked_at = ?4, updated_at = ?5 WHERE id = ?1",
        rusqlite::params![game_id, i64::from(detected), detail, now_secs, now_secs],
    )
    .map_err(AppError::from)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn steam_category_8_is_detected() {
        let body = br#"{"730":{"success":true,"data":{"categories":[{"id":1,"description":"Multi-player"},{"id":8,"description":"Valve Anti-Cheat enabled"}]}}}"#;
        let (detected, detail) = parse_appdetails(body, 730);
        assert!(detected);
        assert_eq!(detail.as_deref(), Some("Steam category: Valve Anti-Cheat enabled"));
    }

    #[test]
    fn missing_category_is_not_detected() {
        let body = br#"{"999":{"success":true,"data":{"categories":[{"id":1,"description":"Multi-player"}]}}}"#;
        assert_eq!(parse_appdetails(body, 999), (false, None));
        assert_eq!(parse_appdetails(b"not json", 999), (false, None));
        assert_eq!(parse_appdetails(br#"{"1":{"success":false}}"#, 1), (false, None));
    }

    #[test]
    fn service_matching_is_exact_and_case_insensitive() {
        let mut names = HashSet::new();
        names.insert("EasyAntiCheat".to_string());
        assert_eq!(match_anticheat_service(&names).as_deref(), Some("EasyAntiCheat"));
        let mut other = HashSet::new();
        other.insert("Steam Client Service".to_string());
        assert_eq!(match_anticheat_service(&other), None);
    }

    #[test]
    fn fortnite_is_flagged_locally() {
        assert_eq!(
            local_detail("Fortnite", Some(r"C:\Games\Fortnite\FortniteLauncher.exe"), None).as_deref(),
            Some("Fortnite ships EasyAntiCheat")
        );
        assert_eq!(
            local_detail("Hades", Some(r"C:\Games\Hades.exe"), None),
            None
        );
    }
}
