//! XInput slot probing. Public XInput APIs do not say which slot is ours, so
//! the virtual slot is found by pulsing a button on the virtual pad and
//! scanning the four slots for the change (VIIPER has no slot API).

use std::time::{Duration, Instant};

#[cfg(windows)]
use windows::Win32::UI::Input::XboxController::{XInputGetState, XINPUT_STATE};

/// Slots (0..4) with a connected XInput device.
pub fn connected_slots() -> Vec<u32> {
    (0..4).filter(|&slot| slot_buttons(slot).is_some()).collect()
}

/// Button bits for a slot, or None when nothing is connected there.
pub fn slot_buttons(slot: u32) -> Option<u16> {
    #[cfg(windows)]
    unsafe {
        let mut state = XINPUT_STATE::default();
        if XInputGetState(slot, &mut state) == 0 {
            return Some(state.Gamepad.wButtons.0);
        }
    }
    None
}

/// Poll until some slot shows `bit` set, or the timeout passes. Used right
/// after pulsing the virtual pad: the changing slot is ours.
pub fn find_slot_with_button(bit: u16, timeout: Duration) -> Option<u32> {
    let deadline = Instant::now() + timeout;
    loop {
        for slot in 0..4 {
            if slot_buttons(slot).is_some_and(|b| b & bit != 0) {
                return Some(slot);
            }
        }
        if Instant::now() >= deadline {
            return None;
        }
        std::thread::sleep(Duration::from_millis(10));
    }
}

/// Is another process running elevated? Used to warn that a medium-integrity
/// hook cannot suppress keys destined for an elevated game window (UIPI).
/// Returns None when the answer cannot be determined.
#[cfg(windows)]
pub fn process_is_elevated(pid: u32) -> Option<bool> {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::Security::{GetTokenInformation, TokenElevation, TOKEN_ELEVATION};
    use windows::Win32::System::Threading::{OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION};

    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut elevation = TOKEN_ELEVATION::default();
        let mut len: u32 = 0;
        let ok = GetTokenInformation(
            handle,
            TokenElevation,
            Some(&mut elevation as *mut _ as *mut std::ffi::c_void),
            std::mem::size_of::<TOKEN_ELEVATION>() as u32,
            &mut len,
        );
        let _ = CloseHandle(handle);
        ok.ok()?;
        Some(elevation.TokenIsElevated != 0)
    }
}

#[cfg(not(windows))]
pub fn process_is_elevated(_pid: u32) -> Option<bool> {
    None
}

#[cfg(windows)]
pub fn current_process_is_elevated() -> bool {
    process_is_elevated(std::process::id()).unwrap_or(false)
}

#[cfg(not(windows))]
pub fn current_process_is_elevated() -> bool {
    false
}
