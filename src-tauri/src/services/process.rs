//! Process helpers shared by the watcher, `Detect process` and `Force quit`.

use std::collections::HashMap;
use std::process::Command;

use serde::Serialize;
use sysinfo::{Pid, Process, ProcessRefreshKind, ProcessesToUpdate, RefreshKind, System};
use windows::Win32::Foundation::{HWND, LPARAM};
use windows::Win32::UI::WindowsAndMessaging::{
    EnumWindows, GetWindowTextLengthW, GetWindowTextW, GetWindowThreadProcessId,
};
use windows::core::BOOL;
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessInfo {
    pub pid: u32,
    pub name: String,
    pub window_title: String,
}

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// Command for a short-lived console utility (`netsh`, `reg`, `powershell`)
/// whose output Stash reads programmatically. Without `CREATE_NO_WINDOW`,
/// Windows allocates a visible console window for the child every time it
/// runs, so a terminal box flashes on screen (Wi-Fi menu: `netsh`; game page,
/// every 5s: `reg query` via screenshot sync). Stash itself is a GUI-subsystem
/// binary in release, but that only stops Stash's *own* console - children
/// still get one unless told not to.
pub fn quiet_command(program: &str) -> Command {
    let mut command = Command::new(program);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    command
}

pub fn new_system() -> System {
    // Only processes are refreshed — never CPU, memory or disks.
    System::new_with_specifics(
        RefreshKind::nothing().with_processes(ProcessRefreshKind::nothing()),
    )
}

/// Enumerate visible window titles keyed by owning PID.
fn window_titles() -> HashMap<u32, String> {
    unsafe extern "system" fn callback(hwnd: HWND, lparam: LPARAM) -> BOOL {
        // SAFETY: called synchronously by EnumWindows with a valid window
        // handle and the pointer passed in `window_titles`, which is alive for
        // the whole enumeration.
        unsafe {
            let mut pid = 0u32;
            GetWindowThreadProcessId(hwnd, Some(&mut pid));
            let length = GetWindowTextLengthW(hwnd);
            if length > 0 {
                let mut buffer = vec![0u16; length as usize + 1];
                GetWindowTextW(hwnd, &mut buffer);
                let title = String::from_utf16_lossy(&buffer[..length as usize]);
                if !title.is_empty() {
                    let titles = &mut *(lparam.0 as *mut HashMap<u32, String>);
                    titles.entry(pid).or_insert(title);
                }
            }
        }
        // Keep enumerating.
        BOOL(1)
    }

    let mut titles = HashMap::new();
    // SAFETY: the callback only writes to `titles` for the duration of the
    // synchronous enumeration, and never stores the raw pointer.
    unsafe {
        let _ = EnumWindows(Some(callback), LPARAM(&mut titles as *mut _ as isize));
    }
    titles
}

pub fn list_processes() -> Vec<ProcessInfo> {
    let mut system = new_system();
    system.refresh_processes(ProcessesToUpdate::All, true);
    let titles = window_titles();

    let mut processes: Vec<ProcessInfo> = system
        .processes()
        .values()
        .map(|process: &Process| ProcessInfo {
            pid: process.pid().as_u32(),
            name: process.name().to_string_lossy().into_owned(),
            window_title: titles
                .get(&process.pid().as_u32())
                .cloned()
                .unwrap_or_default(),
        })
        .collect();
    processes.sort_by(|a, b| {
        a.name
            .to_lowercase()
            .cmp(&b.name.to_lowercase())
            .then(a.pid.cmp(&b.pid))
    });
    processes
}

/// True when any process matches the tracked executable name (case-insensitive).
pub fn name_exists(system: &System, track_process: &str) -> bool {
    system.processes().values().any(|process| {
        process
            .name()
            .to_string_lossy()
            .eq_ignore_ascii_case(track_process)
    })
}

/// Collect a PID and all its descendants, so an updater/launcher child keeps a
/// session alive after the original process exits.
pub fn pid_with_descendants(system: &System, root: u32) -> Vec<u32> {
    let mut found = vec![root];
    let mut changed = true;
    while changed {
        changed = false;
        for process in system.processes().values() {
            let pid = process.pid().as_u32();
            if found.contains(&pid) {
                continue;
            }
            if process
                .parent()
                .is_some_and(|parent| found.contains(&parent.as_u32()))
            {
                found.push(pid);
                changed = true;
            }
        }
    }
    found
}

pub fn is_pid_alive(system: &System, pid: u32) -> bool {
    system.process(Pid::from_u32(pid)).is_some()
}

pub fn kill_pid(system: &System, pid: u32) {
    if let Some(process) = system.process(Pid::from_u32(pid)) {
        let _ = process.kill();
    }
}

/// Kill every process whose name matches, plus the root PID's tree.
pub fn kill_matching(root_pid: Option<u32>, track_process: Option<&str>) {
    let system = new_system();
    let mut targets: Vec<u32> = Vec::new();
    if let Some(root) = root_pid {
        targets.extend(pid_with_descendants(&system, root));
    }
    if let Some(name) = track_process {
        for process in system.processes().values() {
            if process.name().to_string_lossy().eq_ignore_ascii_case(name) {
                targets.push(process.pid().as_u32());
            }
        }
    }
    targets.sort_unstable();
    targets.dedup();
    for pid in targets {
        kill_pid(&system, pid);
    }
}
