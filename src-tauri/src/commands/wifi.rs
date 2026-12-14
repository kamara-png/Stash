//! Wi-Fi status and shortcuts for the title-bar Wi-Fi menu.
//!
//! Windows owns the actual networking stack, so these helpers read the
//! connection state with `netsh wlan`, ask Windows to connect to a saved
//! network, and jump to the Windows Wi-Fi settings page. No credentials are
//! ever collected or stored by Stash.

use serde::Serialize;
use tauri::State;

use crate::error::{AppError, AppResult};
use crate::AppState;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiStatus {
    pub connected: bool,
    pub ssid: Option<String>,
    pub signal_percent: Option<i64>,
    pub state: Option<String>,
}

fn run_netsh(args: &[&str]) -> AppResult<String> {
    let output = std::process::Command::new("netsh")
        .args(args)
        .output()
        .map_err(|error| AppError::internal(format!("Could not run netsh: {error}")))?;
    if !output.status.success() {
        return Err(AppError::network("Wi-Fi is unavailable on this PC"));
    }
    Ok(String::from_utf8_lossy(&output.stdout).into_owned())
}

/// Parse a `netsh` "key : value" line, if the key matches.
fn field<'a>(line: &'a str, key: &str) -> Option<&'a str> {
    let (name, value) = line.split_once(':')?;
    if name.trim() == key {
        Some(value.trim())
    } else {
        None
    }
}

#[tauri::command]
pub async fn wifi_status(_state: State<'_, AppState>) -> AppResult<WifiStatus> {
    let output = run_netsh(&["wlan", "show", "interfaces"])?;
    let mut status = WifiStatus {
        connected: false,
        ssid: None,
        signal_percent: None,
        state: None,
    };
    // netsh lists every interface, including disconnected secondary/virtual
    // adapters (e.g. Qualcomm DBS "Wi-Fi 4"). The first connected interface
    // wins; later disconnected ones must not overwrite it.
    let mut found_connected = false;
    for line in output.lines() {
        if let Some(value) = field(line, "State") {
            if value.eq_ignore_ascii_case("connected") && !found_connected {
                found_connected = true;
                status.connected = true;
                status.state = Some(value.to_string());
                status.ssid = None;
                status.signal_percent = None;
            } else if !found_connected {
                status.state = Some(value.to_string());
            }
        } else if found_connected && status.ssid.is_none() {
            if let Some(value) = field(line, "SSID") {
                status.ssid = Some(value.to_string());
            } else if let Some(value) = field(line, "Signal") {
                status.signal_percent = value.trim_end_matches('%').trim().parse().ok();
            }
        }
    }
    // Include the SSID only while actually connected.
    if !status.connected {
        status.ssid = None;
        status.signal_percent = None;
    }
    Ok(status)
}

/// Names of Wi-Fi networks Windows can currently see.
#[tauri::command]
pub async fn wifi_networks(_state: State<'_, AppState>) -> AppResult<Vec<String>> {
    let output = run_netsh(&["wlan", "show", "networks"])?;
    let mut networks = Vec::new();
    for line in output.lines() {
        // `netsh wlan show networks` labels them "SSID 1", "SSID 2", ...
        let name = line.split(':').next().unwrap_or("").trim();
        if name == "SSID" || name.starts_with("SSID ") {
            let value = line.split_once(':').map(|(_, v)| v.trim()).unwrap_or("");
            if !value.is_empty() && !networks.iter().any(|existing| existing == value) {
                networks.push(value.to_string());
            }
        }
    }
    networks.truncate(24);
    Ok(networks)
}

/// Ask Windows to connect to a previously joined (saved) network.
#[tauri::command]
pub async fn wifi_connect(_state: State<'_, AppState>, ssid: String) -> AppResult<()> {
    let ssid = ssid.trim();
    if ssid.is_empty() {
        return Err(AppError::invalid("No network selected"));
    }
    run_netsh(&["wlan", "connect", &format!("name={ssid}")])?;
    Ok(())
}

/// Open the Windows Wi-Fi settings page.
#[tauri::command]
pub async fn wifi_open_settings(_state: State<'_, AppState>) -> AppResult<()> {
    std::process::Command::new("explorer")
        .arg("ms-settings:network-wifi")
        .spawn()
        .map_err(|error| AppError::internal(format!("Could not open Wi-Fi settings: {error}")))?;
    Ok(())
}
