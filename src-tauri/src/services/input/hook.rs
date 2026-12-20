//! Windows capture: `WH_KEYBOARD_LL` + `WH_MOUSE_LL` hooks and Raw Input
//! mouse deltas on their own thread with a message loop. Suppression
//! (returning 1 from the LL callback) happens only while the game window is
//! focused (or in test mode). Per Microsoft docs a nonzero return also keeps
//! the key from Raw Input-only games in the normal separate-process case;
//! this process deliberately does not register keyboard Raw Input, which
//! would stop LL hook delivery to ourselves. Nothing here logs keystrokes:
//! callbacks only update the in-memory held set.

use std::collections::{HashMap, HashSet};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, RwLock};

use windows::Win32::Foundation::{HINSTANCE, LPARAM, LRESULT, WPARAM};
use windows::Win32::UI::WindowsAndMessaging::{
    CallNextHookEx, CreateWindowExW, DefWindowProcW, DispatchMessageW, GetMessageW,
    RegisterClassW, SetWindowsHookExW, TranslateMessage, UnhookWindowsHookEx,
    WINDOWS_HOOK_ID, WH_KEYBOARD_LL, WH_MOUSE_LL, WM_INPUT, WM_LBUTTONDOWN, WM_LBUTTONUP,
    WM_MBUTTONDOWN, WM_MBUTTONUP, WM_RBUTTONDOWN, WM_RBUTTONUP, WNDCLASSW, WS_OVERLAPPED,
};

use super::mapping::{is_panic_chord, MouseStick};
use super::profile::InputProfile;

static CAPTURE: RwLock<Option<Arc<CaptureState>>> = RwLock::new(None);

fn capture() -> Option<Arc<CaptureState>> {
    CAPTURE.read().ok().and_then(|guard| guard.clone())
}

fn set_capture(state: Arc<CaptureState>) {
    if let Ok(mut guard) = CAPTURE.write() {
        *guard = Some(state);
    }
}

pub fn clear_capture() {
    if let Ok(mut guard) = CAPTURE.write() {
        *guard = None;
    }
}

#[derive(Debug)]
pub struct CaptureInner {
    pub profile: InputProfile,
    pub held: HashSet<String>,
    pub mouse: MouseStick,
    /// Lower-cased process names whose windows count as "the game".
    pub target_names: HashSet<String>,
    /// Root pid from Stash's spawn plus refreshed descendants.
    pub target_pids: HashSet<u32>,
}

pub struct CaptureState {
    pub inner: Mutex<CaptureInner>,
    /// Set by the engine loop's focus poll (and the callbacks as a fast path).
    pub focused: AtomicBool,
    pub test_mode: AtomicBool,
    pub panic: AtomicBool,
    pub stop: AtomicBool,
}

impl CaptureState {
    pub fn new(profile: InputProfile, target_names: HashSet<String>, test_mode: bool) -> Self {
        Self {
            inner: Mutex::new(CaptureInner {
                profile,
                held: HashSet::new(),
                mouse: MouseStick::new(),
                target_names,
                target_pids: HashSet::new(),
            }),
            focused: AtomicBool::new(test_mode),
            test_mode: AtomicBool::new(test_mode),
            panic: AtomicBool::new(false),
            stop: AtomicBool::new(false),
        }
    }

    pub fn capturing(&self) -> bool {
        self.test_mode.load(Ordering::Relaxed) || self.focused.load(Ordering::Relaxed)
    }

    pub fn clear_held(&self) {
        if let Ok(mut inner) = self.inner.lock() {
            inner.held.clear();
            inner.mouse.reset();
        }
    }
}

/// VK code -> KeyboardEvent.code name. Only codes the profile validator
/// accepts are produced, so unmapped keys always pass through untouched.
pub fn vk_to_code_name(vk: u32) -> Option<&'static str> {
    Some(match vk {
        0x1B => "Escape",
        0x09 => "Tab",
        0x20 => "Space",
        0x08 => "Backspace",
        0x0D => "Enter",
        0xA0 => "ShiftLeft",
        0xA1 => "ShiftRight",
        0xA2 => "ControlLeft",
        0xA3 => "ControlRight",
        0xA4 => "AltLeft",
        0xA5 => "AltRight",
        0x5B => "MetaLeft",
        0x5C => "MetaRight",
        0x25 => "ArrowLeft",
        0x26 => "ArrowUp",
        0x27 => "ArrowRight",
        0x28 => "ArrowDown",
        0x24 => "Home",
        0x23 => "End",
        0x21 => "PageUp",
        0x22 => "PageDown",
        0x2D => "Insert",
        0x2E => "Delete",
        0x14 => "CapsLock",
        0x70 => "F1",
        0x71 => "F2",
        0x72 => "F3",
        0x73 => "F4",
        0x74 => "F5",
        0x75 => "F6",
        0x76 => "F7",
        0x77 => "F8",
        0x78 => "F9",
        0x79 => "F10",
        0x7A => "F11",
        0x7B => "F12",
        _ => return None,
    })
}

/// KeyboardEvent.code -> VK code (inverse of the table above, plus letters
/// and digits handled arithmetically). Used by the pad-to-keys mode.
pub fn code_name_to_vk(code: &str) -> Option<u16> {
    let named: HashMap<&str, u16> = [
        ("Escape", 0x1B),
        ("Tab", 0x09),
        ("Space", 0x20),
        ("Backspace", 0x08),
        ("Enter", 0x0D),
        ("ShiftLeft", 0xA0),
        ("ShiftRight", 0xA1),
        ("ControlLeft", 0xA2),
        ("ControlRight", 0xA3),
        ("AltLeft", 0xA4),
        ("AltRight", 0xA5),
        ("MetaLeft", 0x5B),
        ("MetaRight", 0x5C),
        ("ArrowLeft", 0x25),
        ("ArrowUp", 0x26),
        ("ArrowRight", 0x27),
        ("ArrowDown", 0x28),
        ("Home", 0x24),
        ("End", 0x23),
        ("PageUp", 0x21),
        ("PageDown", 0x22),
        ("Insert", 0x2D),
        ("Delete", 0x2E),
        ("CapsLock", 0x14),
    ]
    .into_iter()
    .collect();
    if let Some(vk) = named.get(code) {
        return Some(*vk);
    }
    if code.len() == 4 && code.starts_with("Key") {
        let c = code.as_bytes()[3];
        if c.is_ascii_uppercase() {
            return Some(u16::from(c));
        }
    }
    if code.len() == 6 && code.starts_with("Digit") {
        let c = code.as_bytes()[5];
        if c.is_ascii_digit() {
            return Some(u16::from(c));
        }
    }
    if code.len() >= 2 && code.starts_with('F')
        && let Ok(n) = code[1..].parse::<u16>()
            && (1..=12).contains(&n) {
                return Some(0x70 + n - 1);
            }
    None
}

fn vk_letter_or_digit(vk: u32) -> Option<String> {
    match vk {
        0x30..=0x39 => Some(format!("Digit{}", char::from_digit(vk - 0x30, 10)?)),
        0x41..=0x5A => Some(format!("Key{}", char::from_u32(vk)?)),
        _ => None,
    }
}

fn code_for_vk(vk: u32) -> Option<String> {
    vk_to_code_name(vk).map(str::to_string).or_else(|| vk_letter_or_digit(vk))
}

unsafe extern "system" fn keyboard_proc(n_code: i32, w_param: WPARAM, l_param: LPARAM) -> LRESULT {
    let Some(state) = capture() else {
        return unsafe { CallNextHookEx(None, n_code, w_param, l_param) };
    };
    if n_code < 0 {
        return unsafe { CallNextHookEx(None, n_code, w_param, l_param) };
    }
    // KBDLLHOOKSTRUCT: vkCode u32, scanCode u32, flags u32, time u32, extraInfo usize.
    let vk = unsafe { *(l_param.0 as *const u32) };
    let flags = unsafe { *(l_param.0 as *const u32).add(2) };
    let injected = flags & 0x10 != 0; // LLKHF_INJECTED: our own SendInput keys
    let is_down = w_param.0 == 0x0100 || w_param.0 == 0x0104; // WM_KEYDOWN / WM_SYSKEYDOWN

    if !injected {
        // Panic chord first, before any profile binding.
        let f10_down = vk == 0x79 && is_down;
        if f10_down {
            let ctrl = unsafe { windows::Win32::UI::Input::KeyboardAndMouse::GetAsyncKeyState(0x11) < 0 };
            let alt = unsafe { windows::Win32::UI::Input::KeyboardAndMouse::GetAsyncKeyState(0x12) < 0 };
            if is_panic_chord(ctrl, alt, true) {
                state.panic.store(true, Ordering::SeqCst);
                state.clear_held();
                return LRESULT(1);
            }
        }
        if let Some(code) = code_for_vk(vk) {
            let source = format!("key:{code}");
            if state.capturing() {
                // Blocking lock while capturing: a try_lock fallthrough would
                // pass the keydown to the game, drop it from `held`, then
                // swallow the keyup and stick the key in the game.
                if let Ok(mut inner) = state.inner.lock()
                    && inner.profile.target_for(&source).is_some() {
                        if is_down {
                            inner.held.insert(source.clone());
                        } else {
                            inner.held.remove(&source);
                        }
                        drop(inner);
                        return LRESULT(1); // suppress: bound key never reaches the game/OS
                    }
            } else {
                state.clear_held();
            }
        }
    }
    unsafe { CallNextHookEx(None, n_code, w_param, l_param) }
}

unsafe extern "system" fn mouse_proc(n_code: i32, w_param: WPARAM, l_param: LPARAM) -> LRESULT {
    let Some(state) = capture() else {
        return unsafe { CallNextHookEx(None, n_code, w_param, l_param) };
    };
    if n_code < 0 || !state.capturing() {
        return unsafe { CallNextHookEx(None, n_code, w_param, l_param) };
    }
    let source = match w_param.0 {
        x if x == WM_LBUTTONDOWN as usize || x == WM_LBUTTONUP as usize => "mouse:left",
        x if x == WM_RBUTTONDOWN as usize || x == WM_RBUTTONUP as usize => "mouse:right",
        x if x == WM_MBUTTONDOWN as usize || x == WM_MBUTTONUP as usize => "mouse:middle",
        _ => return unsafe { CallNextHookEx(None, n_code, w_param, l_param) },
    };
    let is_down = w_param.0 == WM_LBUTTONDOWN as usize
        || w_param.0 == WM_RBUTTONDOWN as usize
        || w_param.0 == WM_MBUTTONDOWN as usize;
    let _ = l_param;
    if let Ok(mut inner) = state.inner.lock()
        && inner.profile.target_for(source).is_some() {
            if is_down {
                inner.held.insert(source.to_string());
            } else {
                inner.held.remove(source);
            }
            drop(inner);
            return LRESULT(1);
        }
    unsafe { CallNextHookEx(None, n_code, w_param, l_param) }
}

unsafe extern "system" fn window_proc(hwnd: windows::Win32::Foundation::HWND, msg: u32, w: WPARAM, l: LPARAM) -> LRESULT {
    if msg == WM_INPUT {
        handle_raw_mouse(l);
        return LRESULT(0);
    }
    // Stash the CaptureState pointer for the raw-input path only; hooks read
    // the static directly.
    let _ = (hwnd, w);
    unsafe { DefWindowProcW(hwnd, msg, w, l) }
}

fn handle_raw_mouse(l: LPARAM) {
    use windows::Win32::UI::Input::{GetRawInputData, RAWINPUTHEADER, RID_INPUT};
    let Some(state) = capture() else { return };
    if !state.capturing() {
        return;
    }
    // RAWINPUT on x64: 24-byte header, then RAWMOUSE with lLastX at +16 and
    // lLastY at +20 from the mouse struct start (40/44 from buffer start).
    let mut buf = [0u8; 64];
    let mut size = buf.len() as u32;
    let read = unsafe {
        GetRawInputData(
            windows::Win32::UI::Input::HRAWINPUT(l.0 as *mut _),
            RID_INPUT,
            Some(&mut buf as *mut _ as *mut std::ffi::c_void),
            &mut size,
            std::mem::size_of::<RAWINPUTHEADER>() as u32,
        )
    };
    if read == u32::MAX || size < 48 {
        return;
    }
    let dx = i32::from_ne_bytes(buf[40..44].try_into().unwrap());
    let dy = i32::from_ne_bytes(buf[44..48].try_into().unwrap());
    if (dx != 0 || dy != 0)
        && let Ok(mut inner) = state.inner.try_lock() {
            let sens = inner.profile.mouse_sensitivity;
            inner.mouse.add_delta(dx, dy, sens);
        }
}

pub struct HookHandle {
    pub thread_id: u32,
    pub join: std::thread::JoinHandle<()>,
}

/// Spawn the hook thread. Sets the process-wide CAPTURE state first; only one
/// Stash Input runtime may exist at a time (the manager enforces this).
pub fn spawn_hooks(state: Arc<CaptureState>) -> Result<HookHandle, String> {
    set_capture(state.clone());
    let (ready_tx, ready_rx) = std::sync::mpsc::channel::<Result<u32, String>>();
    let join = match std::thread::Builder::new()
        .name("stash-input-hook".to_string())
        .spawn(move || unsafe {
            run_hook_thread(ready_tx);
        }) {
        Ok(j) => j,
        Err(e) => {
            clear_capture();
            return Err(format!("hook thread spawn failed: {e}"));
        }
    };
    let thread_id = match ready_rx.recv() {
        Ok(Ok(id)) => id,
        Ok(Err(e)) => {
            clear_capture();
            let _ = join.join();
            return Err(e);
        }
        Err(_) => {
            clear_capture();
            let _ = join.join();
            return Err("hook thread died during setup".to_string());
        }
    };
    Ok(HookHandle { thread_id, join })
}

pub fn stop_hooks(handle: HookHandle) {
    unsafe {
        let _ = windows::Win32::UI::WindowsAndMessaging::PostThreadMessageW(
            handle.thread_id,
            0x0012, // WM_QUIT
            WPARAM(0),
            LPARAM(0),
        );
    }
    let _ = handle.join.join();
    clear_capture();
}

unsafe fn run_hook_thread(ready_tx: std::sync::mpsc::Sender<Result<u32, String>>) { unsafe {
    use windows::Win32::Foundation::HMODULE;
    use windows::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows::Win32::System::Threading::GetCurrentThreadId;
    use windows::Win32::UI::Input::{RegisterRawInputDevices, RAWINPUTDEVICE, RIDEV_INPUTSINK};
    use windows::Win32::UI::WindowsAndMessaging::HWND_MESSAGE;

    let fail = |ready_tx: std::sync::mpsc::Sender<Result<u32, String>>, msg: String| {
        let _ = ready_tx.send(Err(msg));
    };

    let hinstance = match GetModuleHandleW(None) {
        Ok(h) => h,
        Err(e) => return fail(ready_tx, format!("module handle failed: {e}")),
    };

    let class_name: Vec<u16> = "StashInputHookWindow\0".encode_utf16().collect();
    let wc = WNDCLASSW {
        lpfnWndProc: Some(window_proc),
        hInstance: HINSTANCE(hinstance.0),
        lpszClassName: windows::core::PCWSTR(class_name.as_ptr()),
        ..Default::default()
    };
    let atom = RegisterClassW(&wc);
    if atom == 0 {
        // ERROR_CLASS_ALREADY_EXISTS (1410) on a second start in one process
        // is fine: the class is still usable. Any other failure is fatal.
        let err = std::io::Error::last_os_error();
        if err.raw_os_error() != Some(1410) {
            return fail(ready_tx, format!("RegisterClassW failed: {err}"));
        }
    }
    let hwnd = match CreateWindowExW(
        Default::default(),
        windows::core::PCWSTR(class_name.as_ptr()),
        windows::core::PCWSTR(class_name.as_ptr()),
        WS_OVERLAPPED,
        0,
        0,
        0,
        0,
        Some(HWND_MESSAGE),
        None,
        Some(HINSTANCE(hinstance.0)),
        None,
    ) {
        Ok(h) => h,
        Err(e) => return fail(ready_tx, format!("hidden window failed: {e}")),
    };

    // Raw Input for mouse movement only (usage page 1, usage 2), sink so we
    // still get deltas while the game keeps focus. Keyboard raw input is
    // deliberately NOT registered (see module docs).
    let device = RAWINPUTDEVICE {
        usUsagePage: 1,
        usUsage: 2,
        dwFlags: RIDEV_INPUTSINK,
        hwndTarget: hwnd,
    };
    if let Err(e) = RegisterRawInputDevices(&[device], std::mem::size_of::<RAWINPUTDEVICE>() as u32) {
        tracing::warn!(%e, "raw input registration failed; mouse stick unavailable");
    }

    let kb_hook = match SetWindowsHookExW(WH_KEYBOARD_LL, Some(keyboard_proc), Some(HINSTANCE(hinstance.0)), 0) {
        Ok(h) => h,
        Err(e) => return fail(ready_tx, format!("keyboard hook failed: {e}")),
    };
    let mouse_hook = match SetWindowsHookExW(WH_MOUSE_LL, Some(mouse_proc), Some(HINSTANCE(hinstance.0)), 0) {
        Ok(h) => h,
        Err(e) => {
            let _ = UnhookWindowsHookEx(kb_hook);
            return fail(ready_tx, format!("mouse hook failed: {e}"));
        }
    };

    // Prime the message queue before signalling ready, so a WM_QUIT posted
    // by stop_hooks can never race ahead of queue creation.
    let mut priming = windows::Win32::UI::WindowsAndMessaging::MSG::default();
    let _ = windows::Win32::UI::WindowsAndMessaging::PeekMessageW(
        &mut priming,
        None,
        0,
        0,
        windows::Win32::UI::WindowsAndMessaging::PM_NOREMOVE,
    );

    let _ = ready_tx.send(Ok(GetCurrentThreadId()));

    let mut msg = windows::Win32::UI::WindowsAndMessaging::MSG::default();
    while GetMessageW(&mut msg, None, 0, 0).as_bool() {
        let _ = TranslateMessage(&msg);
        DispatchMessageW(&msg);
    }
    let _ = UnhookWindowsHookEx(mouse_hook);
    let _ = UnhookWindowsHookEx(kb_hook);
    let _ = HMODULE::default();
    let _ = WINDOWS_HOOK_ID(0);
}}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn vk_table_round_trips() {
        for code in ["KeyW", "Digit5", "Space", "ArrowUp", "ShiftLeft", "ControlLeft", "F10", "Escape"] {
            let vk = code_name_to_vk(code).unwrap();
            assert_eq!(code_for_vk(u32::from(vk)).as_deref(), Some(code), "{code}");
        }
        assert!(code_name_to_vk("Numpad1").is_none());
        assert!(code_name_to_vk("F13").is_none());
    }
}
