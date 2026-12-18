//! Physical controller reading (gilrs on Windows.GameInput/XInput) and the
//! pure positional mapping to Xbox targets. SDL3 exposes the same
//! South/East/West/North positional buttons, so swapping the reader for
//! SDL3 later only changes `run_reader`, not the mapping. Two output modes:
//! "virtual" (pad feeds the same virtual Xbox pad as the keyboard, merged in
//! the engine) and "keys" (pad presses send real keyboard keys via SendInput).

use std::collections::HashSet;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use super::hook::code_name_to_vk;
use super::mapping::{btn, clamp_stick, PadState};
use super::profile::InputProfile;

#[derive(Debug, Clone, Default)]
pub struct PadSnapshot {
    pub device: String,
    /// Positional button sources currently held: "pad:South", "pad:LB", ...
    pub pressed: HashSet<String>,
    pub left_x: f32,
    pub left_y: f32,
    pub right_x: f32,
    pub right_y: f32,
    pub left_trigger: f32,
    pub right_trigger: f32,
}

pub struct PhysicalShared {
    pub snapshot: Mutex<Option<PadSnapshot>>,
    pub devices: Mutex<Vec<String>>,
    pub error: Mutex<Option<String>>,
    /// Guided-mapping capture: when set, the next pad button press on a pad
    /// with this name is recorded into `captured` as "pad:South" etc.
    pub capture_for: Mutex<Option<String>>,
    pub captured: Mutex<Option<String>>,
    pub stop: AtomicBool,
}

impl PhysicalShared {
    pub fn new() -> Self {
        Self {
            snapshot: Mutex::new(None),
            devices: Mutex::new(Vec::new()),
            error: Mutex::new(None),
            capture_for: Mutex::new(None),
            captured: Mutex::new(None),
            stop: AtomicBool::new(false),
        }
    }
}

impl Default for PhysicalShared {
    fn default() -> Self {
        Self::new()
    }
}

fn shape_axis(v: f32, deadzone: f32) -> f32 {
    let a = v.abs().min(1.0);
    if a <= deadzone {
        0.0
    } else {
        v.signum() * ((a - deadzone) / (1.0 - deadzone).max(f32::EPSILON)).min(1.0)
    }
}

/// Standard positional mapping (also the fallback when a device has no
/// guided remapping in the profile): South/East/West/North are the face
/// buttons in their physical positions on Xbox, PlayStation and Switch pads.
pub fn standard_target(source: &str) -> Option<&'static str> {
    Some(match source {
        "pad:South" => "A",
        "pad:East" => "B",
        "pad:West" => "X",
        "pad:North" => "Y",
        "pad:LB" => "LB",
        "pad:RB" => "RB",
        "pad:L3" => "L3",
        "pad:R3" => "R3",
        "pad:Start" => "Start",
        "pad:Back" => "Back",
        "pad:DpadUp" => "DpadUp",
        "pad:DpadDown" => "DpadDown",
        "pad:DpadLeft" => "DpadLeft",
        "pad:DpadRight" => "DpadRight",
        _ => return None,
    })
}

fn apply_button(state: &mut PadState, target: &str) {
    let bit = match target {
        "A" => btn::A,
        "B" => btn::B,
        "X" => btn::X,
        "Y" => btn::Y,
        "LB" => btn::LEFT_SHOULDER,
        "RB" => btn::RIGHT_SHOULDER,
        "L3" => btn::LEFT_THUMB,
        "R3" => btn::RIGHT_THUMB,
        "Start" => btn::START,
        "Back" => btn::BACK,
        "DpadUp" => btn::DPAD_UP,
        "DpadDown" => btn::DPAD_DOWN,
        "DpadLeft" => btn::DPAD_LEFT,
        "DpadRight" => btn::DPAD_RIGHT,
        "LT" => {
            state.left_trigger = 255;
            return;
        }
        "RT" => {
            state.right_trigger = 255;
            return;
        }
        _ => return,
    };
    state.buttons |= bit;
}

/// Pure: snapshot + profile -> virtual pad state for the physical pad alone.
pub fn snapshot_to_state(snap: &PadSnapshot, profile: &InputProfile) -> PadState {
    let device_map = profile
        .pad_mappings
        .iter()
        .find(|m| m.device == snap.device);
    let mut state = PadState::default();
    for source in &snap.pressed {
        let target = device_map
            .and_then(|m| m.bindings.iter().find(|b| &b.source == source))
            .map(|b| b.target.as_str())
            .or_else(|| standard_target(source));
        if let Some(target) = target {
            apply_button(&mut state, target);
        }
    }
    state.left_trigger = (snap.left_trigger.clamp(0.0, 1.0) * 255.0).round() as u8;
    state.right_trigger = (snap.right_trigger.clamp(0.0, 1.0) * 255.0).round() as u8;
    let dz = profile.pad_deadzone;
    let (lx, ly) = clamp_stick(shape_axis(snap.left_x, dz), shape_axis(snap.left_y, dz));
    let (rx, ry) = clamp_stick(shape_axis(snap.right_x, dz), shape_axis(snap.right_y, dz));
    state.left_x = lx;
    state.left_y = ly;
    state.right_x = rx;
    state.right_y = ry;
    state
}

/// Keys mode: which keyboard codes a pad press should send, from the guided
/// pad mapping (targets are "key:Space" etc.). Returns (code, down) diffs.
pub fn keys_diff(
    profile: &InputProfile,
    device: &str,
    previous: &HashSet<String>,
    current: &HashSet<String>,
) -> Vec<(String, bool)> {
    let Some(map) = profile.pad_mappings.iter().find(|m| m.device == device) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for binding in &map.bindings {
        let Some(code) = binding.target.strip_prefix("key:") else {
            continue;
        };
        let was = previous.contains(&binding.source);
        let now = current.contains(&binding.source);
        if now && !was {
            out.push((code.to_string(), true));
        } else if was && !now {
            out.push((code.to_string(), false));
        }
    }
    out
}

#[cfg(windows)]
pub fn send_key(code: &str, down: bool) {
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP, VIRTUAL_KEY,
    };
    let Some(vk) = code_name_to_vk(code) else { return };
    let input = INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: VIRTUAL_KEY(vk),
                wScan: 0,
                dwFlags: if down { Default::default() } else { KEYEVENTF_KEYUP },
                time: 0,
                dwExtraInfo: 0,
            },
        },
    };
    unsafe {
        let _ = SendInput(&[input], std::mem::size_of::<INPUT>() as i32);
    }
}

#[cfg(not(windows))]
pub fn send_key(_code: &str, _down: bool) {}

fn gilrs_button_source(button: gilrs::Button) -> Option<&'static str> {
    use gilrs::Button;
    Some(match button {
        Button::South => "pad:South",
        Button::East => "pad:East",
        Button::West => "pad:West",
        Button::North => "pad:North",
        Button::LeftTrigger => "pad:LB",
        Button::RightTrigger => "pad:RB",
        Button::LeftThumb => "pad:L3",
        Button::RightThumb => "pad:R3",
        Button::Start => "pad:Start",
        Button::Select => "pad:Back",
        Button::DPadUp => "pad:DpadUp",
        Button::DPadDown => "pad:DpadDown",
        Button::DPadLeft => "pad:DpadLeft",
        Button::DPadRight => "pad:DpadRight",
        _ => return None,
    })
}

/// Reader thread. Owns the gilrs state; publishes snapshots for the engine
/// (virtual mode) and, in keys mode, sends key diffs itself.
pub fn run_reader(shared: Arc<PhysicalShared>, profile: InputProfile) {
    use gilrs::{Axis, Button, EventType, Gilrs};
    let mut gilrs = match Gilrs::new() {
        Ok(g) => g,
        Err(e) => {
            if let Ok(mut slot) = shared.error.lock() {
                *slot = Some(format!("gamepad backend unavailable: {e}"));
            }
            return;
        }
    };
    let keys_mode = profile.physical_mode == "keys";
    let mut previous_pressed: HashSet<String> = HashSet::new();
    let mut previous_device = String::new();

    while !shared.stop.load(Ordering::Relaxed) {
        while let Some(event) = gilrs.next_event() {
            if let EventType::ButtonPressed(button, _) = event.event
                && let Some(source) = gilrs_button_source(button) {
                    let name = gilrs.gamepad(event.id).name().to_string();
                    let pending = shared
                        .capture_for
                        .lock()
                        .map(|c| c.as_deref() == Some(name.as_str()))
                        .unwrap_or(false);
                    if pending {
                        if let Ok(mut cap) = shared.captured.lock() {
                            *cap = Some(source.to_string());
                        }
                        if let Ok(mut cap) = shared.capture_for.lock() {
                            *cap = None;
                        }
                    }
                }
        }

        let mut devices = Vec::new();
        let mut chosen: Option<PadSnapshot> = None;
        for (_id, gamepad) in gilrs.gamepads() {
            let name = gamepad.name().to_string();
            devices.push(name.clone());
            if chosen.is_some() {
                continue;
            }
            let axis = |a: Axis| gamepad.axis_data(a).map(|v| v.value()).unwrap_or(0.0);
            let pressed: HashSet<String> = [
                Button::South,
                Button::East,
                Button::West,
                Button::North,
                Button::LeftTrigger,
                Button::RightTrigger,
                Button::LeftThumb,
                Button::RightThumb,
                Button::Start,
                Button::Select,
                Button::DPadUp,
                Button::DPadDown,
                Button::DPadLeft,
                Button::DPadRight,
            ]
            .iter()
            .filter_map(|b| gilrs_button_source(*b))
            .filter(|source| {
                let button = [
                    Button::South,
                    Button::East,
                    Button::West,
                    Button::North,
                    Button::LeftTrigger,
                    Button::RightTrigger,
                    Button::LeftThumb,
                    Button::RightThumb,
                    Button::Start,
                    Button::Select,
                    Button::DPadUp,
                    Button::DPadDown,
                    Button::DPadLeft,
                    Button::DPadRight,
                ]
                .iter()
                .find(|b| gilrs_button_source(**b) == Some(source))
                .copied()
                .unwrap();
                gamepad.is_pressed(button)
            })
            .map(str::to_string)
            .collect();
            // gilrs on Windows reports triggers as axes LeftZ/RightZ (-1 idle..1 full).
            let lt = ((axis(Axis::LeftZ) + 1.0) / 2.0).clamp(0.0, 1.0);
            let rt = ((axis(Axis::RightZ) + 1.0) / 2.0).clamp(0.0, 1.0);
            chosen = Some(PadSnapshot {
                device: name,
                pressed,
                left_x: axis(Axis::LeftStickX),
                left_y: axis(Axis::LeftStickY),
                right_x: axis(Axis::RightStickX),
                right_y: axis(Axis::RightStickY),
                left_trigger: lt,
                right_trigger: rt,
            });
        }
        if let Ok(mut slot) = shared.devices.lock() {
            *slot = devices;
        }

        if keys_mode {
            if let Some(snap) = &chosen {
                if snap.device != previous_device {
                    previous_pressed.clear();
                    previous_device = snap.device.clone();
                }
                for (code, down) in keys_diff(&profile, &snap.device, &previous_pressed, &snap.pressed) {
                    send_key(&code, down);
                }
                previous_pressed = snap.pressed.clone();
            } else if !previous_pressed.is_empty() {
                for (code, _) in keys_diff(&profile, &previous_device, &previous_pressed, &HashSet::new()) {
                    send_key(&code, false);
                }
                previous_pressed.clear();
            }
        }

        if let Ok(mut slot) = shared.snapshot.lock() {
            *slot = chosen;
        }
        std::thread::sleep(std::time::Duration::from_millis(8));
    }

    // Never leave a sent key stuck when the reader stops.
    if keys_mode && !previous_pressed.is_empty() {
        for (code, _) in keys_diff(&profile, &previous_device, &previous_pressed, &HashSet::new()) {
            send_key(&code, false);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::services::input::profile::{Binding, InputProfile, PadMapping};

    #[test]
    fn standard_positional_mapping() {
        assert_eq!(standard_target("pad:South"), Some("A"));
        assert_eq!(standard_target("pad:East"), Some("B"));
        assert_eq!(standard_target("pad:West"), Some("X"));
        assert_eq!(standard_target("pad:North"), Some("Y"));
        assert_eq!(standard_target("pad:LT"), None);
    }

    #[test]
    fn snapshot_shapes_triggers_and_deadzone() {
        let p = InputProfile::default_profile();
        let snap = PadSnapshot {
            device: "Test Pad".into(),
            pressed: ["pad:South".to_string()].into_iter().collect(),
            left_x: 0.05,
            left_y: 1.0,
            right_x: 0.0,
            right_y: 0.0,
            left_trigger: 0.5,
            right_trigger: 0.0,
        };
        let s = snapshot_to_state(&snap, &p);
        assert_ne!(s.buttons & btn::A, 0);
        assert_eq!(s.left_x, 0.0);
        assert_eq!(s.left_y, 1.0);
        assert_eq!(s.left_trigger, 128);
    }

    #[test]
    fn guided_mapping_overrides_standard() {
        let mut p = InputProfile::default_profile();
        p.pad_mappings.push(PadMapping {
            device: "Weird Pad".into(),
            bindings: vec![Binding { source: "pad:South".into(), target: "B".into() }],
        });
        let snap = PadSnapshot {
            device: "Weird Pad".into(),
            pressed: ["pad:South".to_string()].into_iter().collect(),
            ..PadSnapshot::default()
        };
        let s = snapshot_to_state(&snap, &p);
        assert_ne!(s.buttons & btn::B, 0);
        assert_eq!(s.buttons & btn::A, 0);
    }

    #[test]
    fn keys_diff_emits_press_and_release_once() {
        let mut p = InputProfile::default_profile();
        p.physical_mode = "keys".into();
        p.pad_mappings.push(PadMapping {
            device: "Pad".into(),
            bindings: vec![Binding { source: "pad:South".into(), target: "key:Space".into() }],
        });
        let a: HashSet<String> = HashSet::new();
        let b: HashSet<String> = ["pad:South".to_string()].into_iter().collect();
        assert_eq!(keys_diff(&p, "Pad", &a, &b), vec![("Space".to_string(), true)]);
        assert_eq!(keys_diff(&p, "Pad", &b, &a), vec![("Space".to_string(), false)]);
        assert!(keys_diff(&p, "Pad", &b, &b).is_empty());
    }
}
