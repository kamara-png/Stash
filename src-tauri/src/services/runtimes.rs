//! Game runtime detection and installation.
//!
//! Windows ships the DirectX core runtime, but the legacy June 2010
//! side-by-side components (`d3dx9_43.dll` and friends) that older games
//! link against are not part of Windows, and neither is the Visual C++
//! runtime many games need. Games usually install these themselves; when a
//! library game was added without its installer (or the pieces were
//! removed), Stash can install the official Microsoft redistributables it
//! bundles — the same pattern as the usbip-win2 installer: downloaded and
//! verified in CI, run elevated only when the user clicks Install in
//! Settings, never silently. GPU drivers are deliberately not bundled:
//! they are per-GPU, signed, fast-moving, and belong to Windows Update and
//! the vendor apps.

use std::path::{Path, PathBuf};

use serde::Serialize;

/// File name of the bundled official DirectX End-User Runtime web installer
/// (dxwebsetup.exe, SHA-256 pinned in CI; see THIRD-PARTY.md). It downloads
/// the legacy components from Microsoft at install time, so installing the
/// DirectX runtime needs an internet connection; the VC++ installers below
/// are fully offline.
pub const DXWEBSETUP: &str = "dxwebsetup.exe";
pub const VC_REDIST_X64: &str = "vc_redist.x64.exe";
pub const VC_REDIST_X86: &str = "vc_redist.x86.exe";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RuntimeKind {
    DirectxLegacy,
    VcX64,
    VcX86,
}

impl RuntimeKind {
    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "directx" => Some(Self::DirectxLegacy),
            "vcX64" => Some(Self::VcX64),
            "vcX86" => Some(Self::VcX86),
            _ => None,
        }
    }

    pub fn file_name(self) -> &'static str {
        match self {
            Self::DirectxLegacy => DXWEBSETUP,
            Self::VcX64 => VC_REDIST_X64,
            Self::VcX86 => VC_REDIST_X86,
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Self::DirectxLegacy => "Legacy DirectX runtime",
            Self::VcX64 => "Visual C++ runtime (64-bit)",
            Self::VcX86 => "Visual C++ runtime (32-bit)",
        }
    }

    /// Silent-install arguments each Microsoft installer accepts.
    pub fn installer_args(self) -> &'static [&'static str] {
        match self {
            Self::DirectxLegacy => &["/silent"],
            Self::VcX64 | Self::VcX86 => &["/install", "/quiet", "/norestart"],
        }
    }

    /// Installer exit codes that mean success: 0, plus 3010 (restart
    /// required, the install itself finished) and, for VC++, 1638 (a newer
    /// version is already installed).
    pub fn success_codes(self) -> &'static [i32] {
        match self {
            Self::DirectxLegacy => &[0, 3010],
            Self::VcX64 | Self::VcX86 => &[0, 3010, 1638],
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeStatus {
    pub directx_legacy: bool,
    pub vc_x64: bool,
    pub vc_x86: bool,
    pub directx_bundled: bool,
    pub vc_x64_bundled: bool,
    pub vc_x86_bundled: bool,
}

/// Pure detection decision from the three probe results (see `status`).
fn assess(directx_dll: bool, vc_system32: bool, vc_syswow64: bool) -> (bool, bool, bool) {
    (directx_dll, vc_system32, vc_syswow64)
}

/// Probe the machine: legacy DirectX counts as present when its x86 or x64
/// `d3dx9_43.dll` copy is in place; VC++ 2015–2022 counts as present when
/// `vcruntime140.dll` is in System32 (64-bit) or SysWOW64 (32-bit).
pub fn status(dirs: &[PathBuf]) -> RuntimeStatus {
    let root = std::env::var("SystemRoot").unwrap_or_else(|_| "C:\\Windows".to_string());
    let system32 = PathBuf::from(&root).join("System32");
    let syswow64 = PathBuf::from(&root).join("SysWOW64");
    let (directx_legacy, vc_x64, vc_x86) = assess(
        system32.join("d3dx9_43.dll").is_file() || syswow64.join("d3dx9_43.dll").is_file(),
        system32.join("vcruntime140.dll").is_file(),
        syswow64.join("vcruntime140.dll").is_file(),
    );
    RuntimeStatus {
        directx_legacy,
        vc_x64,
        vc_x86,
        directx_bundled: bundled_installer(RuntimeKind::DirectxLegacy, dirs).is_some(),
        vc_x64_bundled: bundled_installer(RuntimeKind::VcX64, dirs).is_some(),
        vc_x86_bundled: bundled_installer(RuntimeKind::VcX86, dirs).is_some(),
    }
}

/// Find a bundled runtime installer under any of `dirs` (resource dir when
/// installed, exe dir, and the dev layout's resources folder).
pub fn bundled_installer(kind: RuntimeKind, dirs: &[PathBuf]) -> Option<PathBuf> {
    dirs.iter()
        .flat_map(|d| [d.join("runtimes").join(kind.file_name()), d.join(kind.file_name())])
        .find(|p| p.is_file())
}

fn quote_ps_single(value: &str) -> String {
    format!("'{}'", value.replace('\'', "''"))
}

/// PowerShell that runs one installer elevated and exits with the
/// installer's own exit code (501 when the elevation itself failed, e.g.
/// the user cancelled the administrator prompt).
fn elevated_script(path: &Path, args: &[&str]) -> String {
    let arg_list = args
        .iter()
        .map(|a| quote_ps_single(a))
        .collect::<Vec<_>>()
        .join(",");
    format!(
        "try {{ $p = Start-Process -FilePath {} -ArgumentList @({}) -Verb RunAs -Wait -PassThru -ErrorAction Stop; exit $p.ExitCode }} catch {{ exit 501 }}",
        quote_ps_single(&path.to_string_lossy()),
        arg_list
    )
}

/// Run one bundled runtime installer elevated and wait for it. Returns a
/// user-ready message on failure (cancelled prompt, installer error).
pub fn launch_installer_elevated(path: &Path, kind: RuntimeKind) -> Result<(), String> {
    let script = elevated_script(path, kind.installer_args());
    let status = std::process::Command::new("powershell")
        .args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", &script])
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .status()
        .map_err(|e| format!("could not start the {} installer: {e}", kind.label()))?;
    match status.code() {
        Some(501) => Err(format!(
            "The administrator prompt was cancelled or denied, so the {} wasn't installed. \
             Nothing changed — try again when you're ready.",
            kind.label()
        )),
        Some(code) if kind.success_codes().contains(&code) => Ok(()),
        Some(code) => Err(format!(
            "The {} installer finished with an error (code {code}). \
             Try again, or install it from Microsoft's website.",
            kind.label()
        )),
        None => Err(format!(
            "The {} installer didn't finish cleanly. Try again, or install it from Microsoft's website.",
            kind.label()
        )),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn kind_parsing_and_installer_details() {
        assert_eq!(RuntimeKind::parse("directx"), Some(RuntimeKind::DirectxLegacy));
        assert_eq!(RuntimeKind::parse("vcX64"), Some(RuntimeKind::VcX64));
        assert_eq!(RuntimeKind::parse("vcX86"), Some(RuntimeKind::VcX86));
        assert_eq!(RuntimeKind::parse("dx12"), None);
        assert_eq!(RuntimeKind::DirectxLegacy.file_name(), "dxwebsetup.exe");
        assert_eq!(RuntimeKind::VcX64.file_name(), "vc_redist.x64.exe");
        assert_eq!(RuntimeKind::DirectxLegacy.installer_args(), &["/silent"]);
        assert!(RuntimeKind::VcX86.success_codes().contains(&3010));
        assert!(!RuntimeKind::DirectxLegacy.success_codes().contains(&1638));
    }

    #[test]
    fn assess_maps_probes() {
        assert_eq!(assess(true, false, true), (true, false, true));
        assert_eq!(assess(false, false, false), (false, false, false));
    }

    #[test]
    fn elevated_script_quotes_path_and_passes_exit_code() {
        let script = elevated_script(
            Path::new(r"C:\Stash\runtimes\vc_redist.x64.exe"),
            &["/install", "/quiet"],
        );
        assert!(script.contains("'C:\\Stash\\runtimes\\vc_redist.x64.exe'"), "{script}");
        assert!(script.contains("@('/install','/quiet')"), "{script}");
        assert!(script.contains("exit $p.ExitCode"), "{script}");
        assert!(script.contains("exit 501"), "{script}");
    }

    #[test]
    fn bundled_installer_resolves_runtimes_subdir() {
        let base = std::env::temp_dir().join("stash-runtimes-test");
        let _ = std::fs::remove_dir_all(&base);
        std::fs::create_dir_all(base.join("runtimes")).unwrap();
        std::fs::write(base.join("runtimes").join(VC_REDIST_X64), b"x").unwrap();
        assert_eq!(
            bundled_installer(RuntimeKind::VcX64, std::slice::from_ref(&base)).unwrap(),
            base.join("runtimes").join(VC_REDIST_X64)
        );
        assert!(bundled_installer(RuntimeKind::VcX86, std::slice::from_ref(&base)).is_none());
        let _ = std::fs::remove_dir_all(&base);
    }
}
