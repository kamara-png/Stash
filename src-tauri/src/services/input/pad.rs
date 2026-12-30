//! Virtual Xbox 360 pad backend. Talks to the VIIPER daemon over its public
//! TCP API with the MIT `viiper-client` crate. The GPL-3.0 VIIPER server is a
//! separate process Stash launches or attaches to; no VIIPER server code is
//! linked into Stash.

use std::net::SocketAddr;
use std::path::PathBuf;
use std::time::Duration;

use viiper_client::devices::xbox360::Xbox360Input;
use viiper_client::types::DeviceCreateRequest;
use viiper_client::{DeviceStream, ViiperClient};

use super::mapping::PadState;

pub const VIIPER_ADDR: &str = "127.0.0.1:3242";

pub trait VirtualPad: Send {
    fn set_state(&mut self, state: &PadState) -> Result<(), String>;
    fn disconnect(&mut self) {}
}

/// Conversion from our normalised state to the wire format (pure, tested).
pub fn to_xbox360(state: &PadState) -> Xbox360Input {
    fn stick(v: f32) -> i16 {
        (v.clamp(-1.0, 1.0) * 32767.0).round().clamp(-32768.0, 32767.0) as i16
    }
    Xbox360Input {
        buttons: u32::from(state.buttons),
        lt: state.left_trigger,
        rt: state.right_trigger,
        lx: stick(state.left_x),
        ly: stick(state.left_y),
        rx: stick(state.right_x),
        ry: stick(state.right_y),
        reserved: [0; 6],
    }
}

pub struct ViiperPad {
    client: ViiperClient,
    bus_id: u32,
    dev_id: String,
    stream: DeviceStream,
}

impl ViiperPad {
    pub fn connect(addr: SocketAddr) -> Result<Self, String> {
        let client = ViiperClient::new(addr);
        let bus_id = client
            .bus_list()
            .map_err(|e| format!("VIIPER bus list failed: {e}"))?
            .buses
            .first()
            .copied()
            .map(Ok)
            .unwrap_or_else(|| client.bus_create(None).map(|r| r.bus_id))
            .map_err(|e| format!("VIIPER bus create failed: {e}"))?;
        let device = client
            .bus_device_add(
                bus_id,
                &DeviceCreateRequest {
                    r#type: Some("xbox360".to_string()),
                    id_vendor: None,
                    id_product: None,
                    device_specific: None,
                },
            )
            .map_err(|e| format!("VIIPER device add failed: {e}"))?;
        let stream = client
            .connect_device(device.bus_id, &device.dev_id)
            .map_err(|e| format!("VIIPER device connect failed: {e}"))?;
        Ok(Self {
            client,
            bus_id: device.bus_id,
            dev_id: device.dev_id,
            stream,
        })
    }

    pub fn ping(addr: SocketAddr) -> Result<(), String> {
        ViiperClient::new(addr)
            .ping()
            .map_err(|e| format!("{e}"))
            .map(|_| ())
    }
}

impl VirtualPad for ViiperPad {
    fn set_state(&mut self, state: &PadState) -> Result<(), String> {
        self.stream
            .send(&to_xbox360(state))
            .map_err(|e| format!("VIIPER send failed: {e}"))
    }

    fn disconnect(&mut self) {
        let zero = PadState::default();
        let _ = self.set_state(&zero);
        let _ = self.client.bus_device_remove(self.bus_id, Some(&self.dev_id));
    }
}

impl Drop for ViiperPad {
    /// Never leak a live virtual device when a pad is dropped on an error
    /// path (failed start, engine spawn failure): zero it and remove it.
    fn drop(&mut self) {
        let zero = PadState::default();
        let _ = self.set_state(&zero);
        let _ = self.client.bus_device_remove(self.bus_id, Some(&self.dev_id));
    }
}

/// Discards everything; used by unit tests and as a safe fallback when the
/// VIIPER daemon is unavailable so the caller can report "unavailable"
/// instead of breaking launching.
pub struct NullPad;

impl VirtualPad for NullPad {
    fn set_state(&mut self, _state: &PadState) -> Result<(), String> {
        Ok(())
    }
}

/// Directories an usbip-win2 install puts `usbip.exe` in. The installer does
/// not reliably add itself to PATH, and the VIIPER daemon execs `usbip` by
/// bare name, so Stash looks in the usual places itself.
pub fn usbip_dirs() -> Vec<PathBuf> {
    let mut out = Vec::new();
    for var in ["ProgramFiles", "ProgramFiles(x86)"] {
        if let Ok(dir) = std::env::var(var) {
            out.push(PathBuf::from(dir).join("usbip-win2"));
        }
    }
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        out.push(PathBuf::from(local).join("usbip-win2"));
    }
    if let Ok(exe) = std::env::current_exe()
        && let Some(dir) = exe.parent() {
            out.push(dir.to_path_buf());
            out.push(dir.join("..").join("..").join("binaries"));
        }
    out
}

/// Locate `usbip.exe`: PATH first, then the usual install directories.
pub fn find_usbip() -> Option<PathBuf> {
    if let Ok(path) = std::env::var("PATH") {
        for dir in std::env::split_paths(&path) {
            let candidate = dir.join("usbip.exe");
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }
    usbip_dirs()
        .iter()
        .map(|d| d.join("usbip.exe"))
        .find(|p| p.is_file())
}

/// File name of the bundled upstream usbip-win2 installer (pinned in CI,
/// SHA-256 verified there; see THIRD-PARTY.md). Stash ships it inside its own
/// installer and only ever runs it when the user clicks Install in Controls,
/// which raises the usual administrator prompt. Nothing is installed
/// silently.
pub const USBIP_INSTALLER: &str = "USBip-0.9.8.1-x64.exe";

/// Find the bundled usbip-win2 installer under any of `dirs` (resource dir
/// when installed, exe dir, and the dev layout's resources folder).
pub fn bundled_usbip_installer(dirs: &[PathBuf]) -> Option<PathBuf> {
    dirs.iter()
        .flat_map(|d| [d.join("usbip").join(USBIP_INSTALLER), d.join(USBIP_INSTALLER)])
        .find(|p| p.is_file())
}

fn quote_ps_single(path: &str) -> String {
    format!("'{}'", path.replace('\'', "''"))
}

/// Run the bundled usbip-win2 installer elevated and wait for it to finish.
/// Returns a user-ready message on failure (cancelled UAC, spawn failure);
/// the raw cause is logged by the caller.
pub fn launch_usbip_installer(path: &std::path::Path) -> Result<(), String> {
    let script = format!(
        "try {{ Start-Process -FilePath {} -Verb RunAs -Wait -ErrorAction Stop }} catch {{ exit 1 }}",
        quote_ps_single(&path.to_string_lossy())
    );
    let status = std::process::Command::new("powershell")
        .args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", &script])
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .status()
        .map_err(|e| format!("could not start the usbip-win2 installer: {e}"))?;
    if status.success() {
        Ok(())
    } else {
        Err(
            "The administrator prompt was cancelled or denied, so usbip-win2 wasn't installed. \
             Nothing changed — try again when you're ready."
                .to_string(),
        )
    }
}

/// True when the usbip-win2 kernel driver (`mausbip.sys`) is on disk. The
/// driver alone is not enough: VIIPER also shells out to `usbip.exe`.
pub fn usbip_driver_installed() -> bool {
    let root = std::env::var("SystemRoot").unwrap_or_else(|_| "C:\\Windows".to_string());
    PathBuf::from(root)
        .join("System32")
        .join("drivers")
        .join("mausbip.sys")
        .is_file()
}

/// Prepend `dirs` to a PATH value, skipping ones already present.
pub fn augment_path_var(existing: &str, dirs: &[PathBuf]) -> String {
    let present: Vec<String> = std::env::split_paths(existing)
        .map(|p| p.to_string_lossy().to_lowercase())
        .collect();
    let mut out: Vec<String> = dirs
        .iter()
        .filter(|d| !present.iter().any(|p| p == &d.to_string_lossy().to_lowercase()))
        .map(|d| d.to_string_lossy().to_string())
        .collect();
    if !existing.is_empty() {
        out.push(existing.to_string());
    }
    out.join(";")
}

/// Turn a raw VIIPER/daemon failure into the one sentence a user needs: what
/// is missing and the next step. Raw text belongs in the log, not the UI.
pub fn friendly_input_error(raw: &str) -> String {
    let lower = raw.to_lowercase();
    if lower.contains("usbip") && (lower.contains("not found") || lower.contains("could not find")) {
        return "Stash Input needs one more piece: the usbip-win2 tool, which creates the virtual pad. \
                Install usbip-win2 from github.com/vadimgrn/usbip-win2 (as administrator), then try again."
            .to_string();
    }
    if lower.contains("auto-attach") || lower.contains("409") {
        return "The virtual pad couldn't be created. Make sure the usbip-win2 driver is installed \
                (github.com/vadimgrn/usbip-win2, as administrator), then try again."
            .to_string();
    }
    if lower.contains("never appeared as an xinput") {
        return "The virtual pad was created, but Windows never showed it as an Xbox controller. \
                Install or repair the usbip-win2 driver (github.com/vadimgrn/usbip-win2, as administrator), then try again."
            .to_string();
    }
    if lower.contains("did not answer") {
        return "VIIPER started but didn't respond. Close Stash and try again; \
                if it keeps happening, reinstall Stash."
            .to_string();
    }
    if lower.contains("no executable was found") || lower.contains("is not running and no executable") {
        return raw.to_string();
    }
    raw.replace("409 Conflict: ", "").trim().to_string()
}

/// Try to reach a running VIIPER daemon; otherwise look for the bundled or
/// user-installed executable and start it. Returns Ok once `ping` succeeds.
/// Never installs anything and never elevates.
pub fn ensure_viiper_server(addr: SocketAddr, candidates: &[std::path::PathBuf]) -> Result<(), String> {
    if ViiperPad::ping(addr).is_ok() {
        return Ok(());
    }
    // The daemon execs `usbip` by bare name when attaching a virtual device.
    // Hand it a PATH that includes wherever usbip-win2 actually installed
    // itself, even when the installer never added it to the system PATH.
    for exe in candidates {
        if !exe.is_file() {
            continue;
        }
        let mut cmd = std::process::Command::new(exe);
        cmd.arg("server")
            .arg("--api.addr")
            .arg(addr.to_string())
            .arg("--update-notify=none")
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null());
        if let Some(usbip) = find_usbip()
            && let Some(dir) = usbip.parent() {
                let existing = std::env::var("PATH").unwrap_or_default();
                cmd.env("PATH", augment_path_var(&existing, &[dir.to_path_buf()]));
            }
        let spawned = cmd.spawn();
        if spawned.is_err() {
            continue;
        }
        let deadline = std::time::Instant::now() + Duration::from_secs(6);
        while std::time::Instant::now() < deadline {
            if ViiperPad::ping(addr).is_ok() {
                return Ok(());
            }
            std::thread::sleep(Duration::from_millis(200));
        }
        return Err(format!("VIIPER started from {} but did not answer on {addr}", exe.display()));
    }
    Err("VIIPER is not running and no executable was found next to Stash. \
         Install VIIPER (and the usbip-win2 driver, which needs admin rights) \
         from https://github.com/Alia5/VIIPER, or start the VIIPER daemon yourself.".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::services::input::mapping::{btn, PadState};

    #[test]
    fn conversion_clamps_and_maps() {
        let s = PadState {
            buttons: btn::A | btn::DPAD_UP,
            left_trigger: 255,
            right_trigger: 12,
            left_x: -1.0,
            left_y: 1.0,
            right_x: 0.5,
            right_y: -0.5,
        };
        let x = to_xbox360(&s);
        assert_eq!(x.buttons, 0x1001);
        assert_eq!(x.lt, 255);
        assert_eq!(x.rt, 12);
        assert_eq!(x.lx, -32767);
        assert_eq!(x.ly, 32767);
        assert_eq!(x.rx, 16384);
        assert_eq!(x.ry, -16384);
        let wild = PadState { left_x: 9.0, ..PadState::default() };
        assert_eq!(to_xbox360(&wild).lx, 32767);
    }

    #[test]
    fn usbip_missing_error_becomes_install_guidance() {
        let raw = "VIIPER device add failed: 409 Conflict: Failed to auto-attach device: \
                   exec: \"usbip\": executable file not found in %PATH% \
                   (is the VIIPER daemon running and the usbip-win2 driver installed?)";
        let friendly = friendly_input_error(raw);
        assert!(friendly.contains("usbip-win2 tool"), "{friendly}");
        assert!(friendly.contains("github.com/vadimgrn/usbip-win2"), "{friendly}");
        assert!(!friendly.contains("409"), "{friendly}");
        assert!(!friendly.contains("%PATH%"), "{friendly}");
    }

    #[test]
    fn bundled_installer_resolves_resource_subdir() {
        let base = std::env::temp_dir().join("stash-usbip-test");
        let _ = std::fs::remove_dir_all(&base);
        std::fs::create_dir_all(base.join("usbip")).unwrap();
        std::fs::write(base.join("usbip").join(USBIP_INSTALLER), b"x").unwrap();
        assert_eq!(
            bundled_usbip_installer(std::slice::from_ref(&base)).unwrap(),
            base.join("usbip").join(USBIP_INSTALLER)
        );
        // Directly in the dir also works (exe-next-to-app layout).
        std::fs::write(base.join(USBIP_INSTALLER), b"x").unwrap();
        assert!(bundled_usbip_installer(std::slice::from_ref(&base)).is_some());
        let _ = std::fs::remove_dir_all(&base);
        assert!(bundled_usbip_installer(&[base]).is_none());
        assert_eq!(quote_ps_single(r"C:\Stash\it's.exe"), r"'C:\Stash\it''s.exe'");
    }

    #[test]
    fn augment_path_var_prepends_missing_dirs_only() {
        let existing = r"C:\Windows;C:\Program Files\usbip-win2";
        let out = augment_path_var(existing, &[PathBuf::from(r"C:\Tools\usbip"), PathBuf::from(r"c:\program files\usbip-win2")]);
        assert!(out.starts_with(r"C:\Tools\usbip;"), "{out}");
        assert_eq!(out.match_indices("usbip-win2").count(), 1, "{out}");
        assert_eq!(augment_path_var("", &[PathBuf::from(r"C:\Tools")]), r"C:\Tools");
    }
}
