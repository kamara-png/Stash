//! HidHide cloaking via its CLI. HidHide hides exact device-instance paths
//! (not VID/PID wildcards), and for XInput pads the USB/XUSB companion path
//! must be hidden too or the game still sees the pad. Installation always
//! needs the user's explicit OK (admin driver); Stash only detects an
//! existing install and calls the CLI unprivileged. Every cloak is paired
//! with a restore on every exit path, and failures are surfaced, never
//! swallowed silently.

use std::path::PathBuf;

pub fn cli_path() -> Option<PathBuf> {
    let pf = std::env::var_os("ProgramFiles")?;
    let path = PathBuf::from(pf)
        .join("Nefarius Software Solutions")
        .join("HidHide")
        .join("HidHideCLI.exe");
    path.is_file().then_some(path)
}

pub fn is_installed() -> bool {
    cli_path().is_some()
}

pub fn cloak_args(app_exe: &str, device_paths: &[String]) -> Vec<String> {
    let mut args = vec!["--app-reg".to_string(), app_exe.to_string()];
    for path in device_paths {
        args.push("--dev-hide".to_string());
        args.push(path.clone());
    }
    args.push("--cloak-on".to_string());
    args
}

pub fn restore_args(device_paths: &[String]) -> Vec<String> {
    let mut args = Vec::new();
    for path in device_paths {
        args.push("--dev-unhide".to_string());
        args.push(path.clone());
    }
    args.push("--cloak-off".to_string());
    args
}

fn run_cli(args: &[String]) -> Result<(), String> {
    let cli = cli_path().ok_or_else(|| {
        "HidHide is not installed. It is a driver install that needs your explicit OK \
         in Stash first; Stash never installs drivers on its own."
            .to_string()
    })?;
    let output = std::process::Command::new(cli)
        .args(args)
        .output()
        .map_err(|e| format!("HidHide CLI failed to run: {e}"))?;
    if output.status.success() {
        Ok(())
    } else {
        let detail = String::from_utf8_lossy(&output.stderr).trim().to_string();
        Err(format!(
            "HidHide CLI exited with {}: {}",
            output.status,
            if detail.is_empty() { "no detail (is the HidHide GUI open? only one process may use it at a time)".to_string() } else { detail }
        ))
    }
}

pub fn cloak(app_exe: &str, device_paths: &[String]) -> Result<(), String> {
    if device_paths.is_empty() {
        return Err("no device instance paths supplied to hide".to_string());
    }
    run_cli(&cloak_args(app_exe, device_paths))
}

pub fn restore(device_paths: &[String]) -> Result<(), String> {
    if device_paths.is_empty() {
        return Ok(());
    }
    run_cli(&restore_args(device_paths))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cloak_and_restore_args_are_paired() {
        let paths = vec![
            "HID\\VID_045E&PID_028E\\123".to_string(),
            "USB\\VID_045E&PID_028E\\456".to_string(),
        ];
        let cloak = cloak_args("C:\\Stash\\stash.exe", &paths);
        assert!(cloak.contains(&"--cloak-on".to_string()));
        assert_eq!(cloak.iter().filter(|a| *a == "--dev-hide").count(), 2);
        let restore = restore_args(&paths);
        assert!(restore.contains(&"--cloak-off".to_string()));
        assert_eq!(restore.iter().filter(|a| *a == "--dev-unhide").count(), 2);
    }
}
