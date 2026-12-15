//! Wi-Fi status and controls for the title-bar Wi-Fi menu.
//!
//! Windows owns the actual networking stack, so these helpers read the
//! connection state with `netsh wlan`, ask Windows to connect to saved
//! networks, forget profiles, toggle the radio (autoconfig), reveal the
//! current network's saved password, and jump to Windows settings pages.
//! No credentials are collected or stored by Stash.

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
    pub band: Option<String>,
    pub channel: Option<i64>,
    pub state: Option<String>,
}

fn run_netsh(args: &[&str]) -> AppResult<String> {
    let output = crate::services::process::quiet_command("netsh")
        .args(args)
        .output()
        .map_err(|error| AppError::internal(format!("Could not run netsh: {error}")))?;
    let stdout = String::from_utf8_lossy(&output.stdout).into_owned();
    if !output.status.success() {
        // Surface netsh's own explanation (e.g. "no profile ...") instead of
        // a generic failure.
        let detail = format!(
            "{}{}",
            String::from_utf8_lossy(&output.stderr),
            stdout
        )
        .trim()
        .chars()
        .take(200)
        .collect::<String>();
        return Err(AppError::network(format!(
            "Wi-Fi command failed{}",
            if detail.is_empty() {
                String::new()
            } else {
                format!(": {detail}")
            }
        )));
    }
    Ok(stdout)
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

#[derive(Default)]
struct InterfaceInfo {
    state: Option<String>,
    ssid: Option<String>,
    signal_percent: Option<i64>,
    band: Option<String>,
    channel: Option<i64>,
}

#[tauri::command]
pub async fn wifi_status(_state: State<'_, AppState>) -> AppResult<WifiStatus> {
    let output = run_netsh(&["wlan", "show", "interfaces"])?;

    // netsh lists every interface (including disconnected secondary/virtual
    // adapters such as Qualcomm DBS "Wi-Fi 4"). Collect each block, then
    // report the first connected one — later disconnected adapters must not
    // overwrite it, and the Signal line (which follows SSID) must be read.
    let mut interfaces: Vec<InterfaceInfo> = Vec::new();
    for line in output.lines() {
        if field(line, "Name").is_some() {
            interfaces.push(InterfaceInfo::default());
            continue;
        }
        let Some(current) = interfaces.last_mut() else {
            continue;
        };
        if let Some(value) = field(line, "State") {
            current.state = Some(value.to_string());
        } else if let Some(value) = field(line, "SSID") {
            current.ssid = Some(value.to_string());
        } else if let Some(value) = field(line, "Signal") {
            current.signal_percent = value.trim_end_matches('%').trim().parse().ok();
        } else if let Some(value) = field(line, "Band") {
            current.band = Some(value.to_string());
        } else if let Some(value) = field(line, "Channel") {
            current.channel = value.trim().parse().ok();
        }
    }

    let chosen = interfaces
        .iter()
        .find(|iface| {
            iface
                .state
                .as_deref()
                .is_some_and(|state| state.eq_ignore_ascii_case("connected"))
        })
        .or_else(|| interfaces.first());
    let Some(iface) = chosen else {
        return Ok(WifiStatus {
            connected: false,
            ssid: None,
            signal_percent: None,
            band: None,
            channel: None,
            state: None,
        });
    };
    let connected = iface
        .state
        .as_deref()
        .is_some_and(|state| state.eq_ignore_ascii_case("connected"));
    Ok(WifiStatus {
        connected,
        ssid: if connected { iface.ssid.clone() } else { None },
        signal_percent: if connected { iface.signal_percent } else { None },
        band: if connected { iface.band.clone() } else { None },
        channel: if connected { iface.channel } else { None },
        state: iface.state.clone(),
    })
}

/// Name of the primary Wi-Fi interface ("Wi-Fi" on most PCs).
fn primary_interface_name() -> String {
    run_netsh(&["wlan", "show", "interfaces"])
        .ok()
        .and_then(|output| {
            output
                .lines()
                .find_map(|line| field(line, "Name").map(str::to_string))
        })
        .unwrap_or_else(|| "Wi-Fi".to_string())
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

/// Forget a saved network profile so Windows stops auto-joining it.
#[tauri::command]
pub async fn wifi_forget(_state: State<'_, AppState>, ssid: String) -> AppResult<()> {
    let ssid = ssid.trim();
    if ssid.is_empty() {
        return Err(AppError::invalid("No network selected"));
    }
    run_netsh(&["wlan", "delete", "profile", &format!("name={ssid}")])?;
    Ok(())
}

/// Turn the Wi-Fi radio (autoconfig) on or off. Changing the radio state
/// needs administrator rights, so netsh runs through an elevated PowerShell
/// (`Start-Process -Verb RunAs`), which shows the standard Windows UAC
/// prompt. If the user cancels that prompt the command fails and we say so.
#[tauri::command]
pub async fn wifi_set_radio(_state: State<'_, AppState>, enabled: bool) -> AppResult<()> {
    let interface = primary_interface_name().replace('\'', "");
    let enabled_arg = if enabled { "enabled=yes" } else { "enabled=no" };
    let script = format!(
        "$p = Start-Process netsh -Verb RunAs -Wait -PassThru \
         -ArgumentList 'wlan','set','autoconfig','{enabled_arg}','interface=\"{interface}\"'; \
         exit $p.ExitCode"
    );
    let output = crate::services::process::quiet_command("powershell")
        .args(["-NoProfile", "-Command", &script])
        .output()
        .map_err(|error| AppError::internal(format!("Could not run the Wi-Fi toggle: {error}")))?;
    if !output.status.success() {
        return Err(AppError::invalid(
            "Turning Wi-Fi on/off needs administrator approval. If the Windows prompt was cancelled or blocked, use Windows Wi-Fi settings instead.",
        ));
    }
    Ok(())
}

/// The saved password for a known network, if Windows has one stored.
#[tauri::command]
pub async fn wifi_password(_state: State<'_, AppState>, ssid: String) -> AppResult<Option<String>> {
    let ssid = ssid.trim();
    if ssid.is_empty() {
        return Err(AppError::invalid("No network selected"));
    }
    let output = run_netsh(&[
        "wlan",
        "show",
        "profile",
        &format!("name={ssid}"),
        "key=clear",
    ])?;
    for line in output.lines() {
        if let Some(value) = field(line, "Key Content") {
            if !value.is_empty() {
                return Ok(Some(value.to_string()));
            }
        }
    }
    Ok(None)
}

fn open_ms_settings(uri: &str, label: &str) -> AppResult<()> {
    std::process::Command::new("explorer")
        .arg(uri)
        .spawn()
        .map_err(|error| AppError::internal(format!("Could not open {label}: {error}")))?;
    Ok(())
}

/// Open the Windows Wi-Fi settings page.
#[tauri::command]
pub async fn wifi_open_settings(_state: State<'_, AppState>) -> AppResult<()> {
    open_ms_settings("ms-settings:network-wifi", "Wi-Fi settings")
}

/// Open the Windows date & time settings page.
#[tauri::command]
pub async fn wifi_open_datetime_settings(_state: State<'_, AppState>) -> AppResult<()> {
    open_ms_settings("ms-settings:dateandtime", "date and time settings")
}
