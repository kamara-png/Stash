//! Stash Input runtime: owns the hook thread, the engine loop (125 Hz),
//! the physical-pad reader thread and the virtual pad. One runtime at a
//! time. Every exit path (stop, panic chord, sidecar crash) funnels through
//! the engine thread's teardown: zero the pad, disconnect the virtual
//! device, remove the hooks, restore HidHide visibility. The keyboard is
//! never left blocked.

use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde::Serialize;

use super::hook::{spawn_hooks, stop_hooks, CaptureState, HookHandle};
use super::mapping::{build_state, btn, PadState};
use super::pad::{ensure_viiper_server, VirtualPad, ViiperPad, VIIPER_ADDR};
use super::physical::{run_reader, PhysicalShared};
use super::profile::InputProfile;
use super::xinput;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InputStatus {
    pub running: bool,
    pub game_id: Option<String>,
    pub test_mode: bool,
    pub slot: Option<u32>,
    pub elevated_warning: bool,
    /// Set when the VIIPER stream died mid-session (sidecar crash).
    pub pad_error: Option<String>,
    pub physical_error: Option<String>,
    pub physical_devices: Vec<String>,
    pub viiper_running: bool,
    pub viiper_found: bool,
    pub hidhide_installed: bool,
}

impl Default for InputStatus {
    fn default() -> Self {
        Self {
            running: false,
            game_id: None,
            test_mode: false,
            slot: None,
            elevated_warning: false,
            pad_error: None,
            physical_error: None,
            physical_devices: Vec::new(),
            viiper_running: false,
            viiper_found: false,
            hidhide_installed: super::hidhide::is_installed(),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InputPreflight {
    /// XInput slots with a physical pad connected (ours excluded).
    pub physical_slots: Vec<u32>,
    /// Slot our virtual pad already has, when one is running.
    pub virtual_slot: Option<u32>,
}

struct StatusShared {
    slot: Mutex<Option<u32>>,
    elevated_warning: AtomicBool,
    pad_error: Mutex<Option<String>>,
}

struct Runtime {
    game_id: String,
    state: Arc<CaptureState>,
    physical: Option<Arc<PhysicalShared>>,
    stop: Arc<AtomicBool>,
    shared: Arc<StatusShared>,
    engine: Option<std::thread::JoinHandle<()>>,
    test_mode: bool,
}

pub struct InputManager {
    runtime: Mutex<Option<Runtime>>,
    cloaked_paths: Mutex<Vec<String>>,
}

impl InputManager {
    pub fn new() -> Self {
        Self {
            runtime: Mutex::new(None),
            cloaked_paths: Mutex::new(Vec::new()),
        }
    }

    fn candidate_exes() -> Vec<PathBuf> {
        let mut out: Vec<PathBuf> = Vec::new();
        if let Ok(dir) = std::env::current_exe()
            && let Some(dir) = dir.parent() {
                out.push(dir.join("viiper.exe"));
                out.push(dir.join("binaries").join("viiper.exe"));
                // Dev layout: src-tauri/target/debug/stash.exe -> src-tauri/binaries/
                out.push(dir.join("..").join("..").join("binaries").join("viiper.exe"));
            }
        if let Ok(local) = std::env::var("LOCALAPPDATA") {
            out.push(PathBuf::from(local).join("VIIPER").join("viiper.exe"));
        }
        out
    }

    fn addr() -> std::net::SocketAddr {
        VIIPER_ADDR.parse().expect("static addr")
    }

    pub fn viiper_found() -> bool {
        Self::candidate_exes().iter().any(|p| p.is_file())
    }

    /// Slots with a real pad plugged in. When our virtual pad is already
    /// running its slot is excluded; before launch it does not exist yet, so
    /// every connected slot is physical.
    pub fn preflight(&self) -> InputPreflight {
        let virtual_slot = self
            .runtime
            .lock()
            .ok()
            .and_then(|r| r.as_ref().and_then(|rt| rt.shared.slot.lock().ok().and_then(|s| *s)));
        let physical_slots = xinput::connected_slots()
            .into_iter()
            .filter(|slot| Some(*slot) != virtual_slot)
            .collect();
        InputPreflight {
            physical_slots,
            virtual_slot,
        }
    }

    pub fn status(&self, candidates_extra: &[PathBuf]) -> InputStatus {
        let mut status = InputStatus {
            viiper_running: ViiperPad::ping(Self::addr()).is_ok(),
            viiper_found: Self::viiper_found() || candidates_extra.iter().any(|p| p.is_file()),
            ..InputStatus::default()
        };
        if let Ok(guard) = self.runtime.lock()
            && let Some(rt) = guard.as_ref() {
                status.running = true;
                status.game_id = Some(rt.game_id.clone());
                status.test_mode = rt.test_mode;
                status.slot = rt.shared.slot.lock().ok().and_then(|s| *s);
                status.elevated_warning = rt.shared.elevated_warning.load(Ordering::Relaxed);
                status.pad_error = rt.shared.pad_error.lock().ok().and_then(|e| e.clone());
                if let Some(physical) = &rt.physical {
                    status.physical_devices = physical.devices.lock().map(|d| d.clone()).unwrap_or_default();
                    status.physical_error = physical.error.lock().ok().and_then(|e| e.clone());
                }
            }
        status
    }

    pub fn is_running_for(&self, game_id: &str) -> bool {
        self.runtime
            .lock()
            .map(|r| r.as_ref().is_some_and(|rt| rt.game_id == game_id))
            .unwrap_or(false)
    }

    /// Add the spawned game pid to the focus set (called after launch_impl
    /// spawns the process; before that, process names carry the focus check).
    pub fn set_root_pid(&self, game_id: &str, pid: u32) {
        if let Ok(guard) = self.runtime.lock()
            && let Some(rt) = guard.as_ref()
                && rt.game_id == game_id
                    && let Ok(mut inner) = rt.state.inner.lock() {
                        inner.target_pids.insert(pid);
                    }
    }

    /// Create the virtual pad BEFORE the game starts (some games only probe
    /// controllers at startup), then start capture. `target_names` are the
    /// lower-cased exe/track-process names used for the focus rule.
    pub fn start(
        &self,
        game_id: &str,
        profile: InputProfile,
        target_names: HashSet<String>,
        test_mode: bool,
    ) -> Result<InputStatus, String> {
        if self.is_running_for(game_id) {
            return Ok(self.status(&[]));
        }
        self.stop_game(""); // stop anything else (empty id stops all)

        let addr = Self::addr();
        ensure_viiper_server(addr, &Self::candidate_exes())?;
        let mut pad: Box<dyn VirtualPad> = Box::new(
            ViiperPad::connect(addr).map_err(|e| format!("{e} (is the VIIPER daemon running and the usbip-win2 driver installed?)"))?,
        );

        let state = Arc::new(CaptureState::new(profile.clone(), target_names, test_mode));
        let shared = Arc::new(StatusShared {
            slot: Mutex::new(None),
            elevated_warning: AtomicBool::new(false),
            pad_error: Mutex::new(None),
        });
        let stop = Arc::new(AtomicBool::new(false));

        // Identify our XInput slot by pulsing A and scanning.
        let pulse = PadState { buttons: btn::A, ..PadState::default() };
        let slot = pad
            .set_state(&pulse)
            .and_then(|()| {
                let found = xinput::find_slot_with_button(btn::A, Duration::from_millis(800));
                pad.set_state(&PadState::default())?;
                Ok(found)
            })
            .unwrap_or(None);
        if let Ok(mut s) = shared.slot.lock() {
            *s = slot;
        }

        let hook_handle = match spawn_hooks(state.clone()) {
            Ok(h) => h,
            Err(e) => {
                pad.disconnect();
                return Err(e);
            }
        };

        let physical: Option<Arc<PhysicalShared>> = if profile.physical_mode == "off" {
            None
        } else {
            let shared_physical = Arc::new(PhysicalShared::new());
            let reader_shared = shared_physical.clone();
            let reader_profile = profile.clone();
            std::thread::Builder::new()
                .name("stash-input-pad".to_string())
                .spawn(move || run_reader(reader_shared, reader_profile))
                .ok()
                .map(|_| shared_physical)
        };

        let engine_shared = shared.clone();
        let engine_stop = stop.clone();
        let engine_state = state.clone();
        let engine_physical = physical.clone();
        let cloaked_after: Vec<String> = self.cloaked_paths.lock().map(|c| c.clone()).unwrap_or_default();
        let engine = std::thread::Builder::new()
            .name("stash-input-engine".to_string())
            .spawn(move || {
                engine_loop(
                    pad,
                    hook_handle,
                    engine_state,
                    engine_physical,
                    engine_stop,
                    engine_shared,
                    profile,
                    cloaked_after,
                )
            })
            .map_err(|e| format!("engine thread failed: {e}"))?;

        let runtime = Runtime {
            game_id: game_id.to_string(),
            state: state.clone(),
            physical,
            stop: stop.clone(),
            shared,
            engine: Some(engine),
            test_mode,
        };
        if let Ok(mut guard) = self.runtime.lock() {
            *guard = Some(runtime);
        }
        Ok(self.status(&[]))
    }

    /// Stop capture for a game (or everything when game_id is empty). Blocks
    /// briefly while the engine thread tears down: zero pad, device removed,
    /// hooks gone, HidHide restored.
    pub fn stop_game(&self, game_id: &str) {
        let runtime = {
            let mut guard = match self.runtime.lock() {
                Ok(g) => g,
                Err(_) => return,
            };
            let take = matches!(guard.as_ref(), Some(rt) if game_id.is_empty() || rt.game_id == game_id);
            if take {
                guard.take()
            } else {
                None
            }
        };
        if let Some(mut rt) = runtime {
            rt.stop.store(true, Ordering::SeqCst);
            rt.state.stop.store(true, Ordering::SeqCst);
            if let Some(physical) = &rt.physical {
                physical.stop.store(true, Ordering::SeqCst);
            }
            if let Some(engine) = rt.engine.take() {
                let _ = engine.join();
            }
        }
    }

    /// Cloak physical pads with HidHide (only when already installed). Paths
    /// are exact device-instance paths; failures are returned, not hidden.
    pub fn cloak(&self, device_paths: &[String]) -> Result<(), String> {
        let app_exe = std::env::current_exe()
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_default();
        super::hidhide::cloak(&app_exe, device_paths)?;
        if let Ok(mut cloaked) = self.cloaked_paths.lock() {
            *cloaked = device_paths.to_vec();
        }
        Ok(())
    }

    pub fn restore_cloaked(&self) {
        let paths = self
            .cloaked_paths
            .lock()
            .map(|mut c| std::mem::take(&mut *c))
            .unwrap_or_default();
        if !paths.is_empty()
            && let Err(e) = super::hidhide::restore(&paths) {
                tracing::warn!(%e, "HidHide restore failed");
            }
    }

    pub fn physical_shared(&self) -> Option<Arc<PhysicalShared>> {
        self.runtime
            .lock()
            .ok()
            .and_then(|g| g.as_ref().and_then(|rt| rt.physical.clone()))
    }
}

impl Default for InputManager {
    fn default() -> Self {
        Self::new()
    }
}

#[allow(clippy::too_many_arguments)]
fn engine_loop(
    mut pad: Box<dyn VirtualPad>,
    hook_handle: HookHandle,
    state: Arc<CaptureState>,
    physical: Option<Arc<PhysicalShared>>,
    stop: Arc<AtomicBool>,
    shared: Arc<StatusShared>,
    profile: InputProfile,
    cloaked_paths: Vec<String>,
) {
    let mut last_sent: Option<PadState> = None;
    let mut last_keepalive = Instant::now();
    let mut last_focus_refresh = Instant::now() - Duration::from_secs(1);
    let mut was_focused = false;

    loop {
        if stop.load(Ordering::SeqCst) || state.stop.load(Ordering::SeqCst) || state.panic.load(Ordering::SeqCst) {
            break;
        }
        let now = Instant::now();

        // Focus poll: foreground pid in the tracked set, refreshed from the
        // process tree / exe-name match every 500 ms.
        if now.duration_since(last_focus_refresh) >= Duration::from_millis(500) {
            last_focus_refresh = now;
            refresh_focus(&state);
        }
        let focused = state.capturing();
        if focused && !was_focused
            && let Some(pid) = foreground_pid()
                && xinput::process_is_elevated(pid) == Some(true) && !xinput::current_process_is_elevated() {
                    shared.elevated_warning.store(true, Ordering::Relaxed);
                }
        if !focused && was_focused {
            state.clear_held();
            if last_sent != Some(PadState::default()) {
                if pad.set_state(&PadState::default()).is_err() {
                    break;
                }
                last_sent = Some(PadState::default());
            }
        }
        was_focused = focused;

        let pad_state = {
            let mut inner = match state.inner.lock() {
                Ok(g) => g,
                Err(_) => break,
            };
            let half_life = inner.profile.mouse_return_half_life_ms;
            inner.mouse.tick(8, half_life);
            if !focused {
                PadState::default()
            } else {
                let physical_state = match (&physical, profile.physical_mode.as_str()) {
                    (Some(shared_pad), "virtual") => shared_pad
                        .snapshot
                        .lock()
                        .ok()
                        .and_then(|s| s.clone())
                        .map(|snap| super::physical::snapshot_to_state(&snap, &profile))
                        .unwrap_or_default(),
                    _ => PadState::default(),
                };
                build_state(&inner.held, &inner.mouse, &inner.profile, physical_state)
            }
        };

        let changed = last_sent != Some(pad_state);
        let keepalive_due = now.duration_since(last_keepalive) >= Duration::from_millis(250);
        if focused && (changed || keepalive_due) {
            match pad.set_state(&pad_state) {
                Ok(()) => {
                    last_sent = Some(pad_state);
                    last_keepalive = now;
                }
                Err(e) => {
                    // Sidecar crash: zero attempt in teardown, then bail out
                    // so hooks come down instead of eating keys forever.
                    if let Ok(mut slot) = shared.pad_error.lock() {
                        *slot = Some(format!("virtual pad stream lost: {e}"));
                    }
                    break;
                }
            }
        }
        std::thread::sleep(Duration::from_millis(8));
    }

    // Teardown on every path: release everything, unplug, unhook, uncloak.
    let _ = pad.set_state(&PadState::default());
    pad.disconnect();
    if let Some(shared_pad) = &physical {
        shared_pad.stop.store(true, Ordering::SeqCst);
    }
    stop_hooks(hook_handle);
    if !cloaked_paths.is_empty()
        && let Err(e) = super::hidhide::restore(&cloaked_paths) {
            tracing::warn!(%e, "HidHide restore on shutdown failed");
        }
}

#[cfg(windows)]
fn foreground_pid() -> Option<u32> {
    use windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow;
    unsafe {
        let hwnd = GetForegroundWindow();
        if hwnd.is_invalid() {
            return None;
        }
        let mut pid: u32 = 0;
        let _ = windows::Win32::UI::WindowsAndMessaging::GetWindowThreadProcessId(hwnd, Some(&mut pid));
        (pid != 0).then_some(pid)
    }
}

#[cfg(not(windows))]
fn foreground_pid() -> Option<u32> {
    None
}

fn refresh_focus(state: &CaptureState) {
    let fg = foreground_pid();
    let mut system = crate::services::process::new_system();
    system.refresh_processes(sysinfo::ProcessesToUpdate::All, true);
    if let Ok(mut inner) = state.inner.lock() {
        // Follow the whole process tree from any known root pid.
        let roots: Vec<u32> = inner.target_pids.iter().copied().collect();
        for root in roots {
            for pid in crate::services::process::pid_with_descendants(&system, root) {
                inner.target_pids.insert(pid);
            }
        }
        let focused = match fg {
            Some(pid) => {
                if inner.target_pids.contains(&pid) {
                    true
                } else if let Some(proc_) = system.process(sysinfo::Pid::from(pid as usize)) {
                    let name = proc_.name().to_string_lossy().to_lowercase();
                    inner.target_names.contains(&name)
                } else {
                    false
                }
            }
            None => false,
        };
        state.focused.store(focused || state.test_mode.load(Ordering::Relaxed), Ordering::Relaxed);
    }
}
