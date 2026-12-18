//! Pure mapping: held inputs + mouse motion in, virtual pad state out. No
//! Windows calls in here, so every rule (opposite-direction cancel, diagonal
//! circle clamp, mouse curve/return-to-centre, pad merging) is unit tested.

use std::collections::HashSet;

use super::profile::InputProfile;

/// One frame of virtual Xbox 360 state. Axes are -1..=1 (Y up positive),
/// triggers 0..=255.
#[derive(Debug, Clone, Copy, PartialEq, Default)]
pub struct PadState {
    pub buttons: u16,
    pub left_x: f32,
    pub left_y: f32,
    pub right_x: f32,
    pub right_y: f32,
    pub left_trigger: u8,
    pub right_trigger: u8,
}

pub mod btn {
    pub const DPAD_UP: u16 = 0x0001;
    pub const DPAD_DOWN: u16 = 0x0002;
    pub const DPAD_LEFT: u16 = 0x0004;
    pub const DPAD_RIGHT: u16 = 0x0008;
    pub const START: u16 = 0x0010;
    pub const BACK: u16 = 0x0020;
    pub const LEFT_THUMB: u16 = 0x0040;
    pub const RIGHT_THUMB: u16 = 0x0080;
    pub const LEFT_SHOULDER: u16 = 0x0100;
    pub const RIGHT_SHOULDER: u16 = 0x0200;
    pub const A: u16 = 0x1000;
    pub const B: u16 = 0x2000;
    pub const X: u16 = 0x4000;
    pub const Y: u16 = 0x8000;
}

fn button_bit(target: &str) -> Option<u16> {
    Some(match target {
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
        _ => return None,
    })
}

/// Clamp a stick vector into the unit circle, preserving direction.
pub fn clamp_stick(x: f32, y: f32) -> (f32, f32) {
    let len = (x * x + y * y).sqrt();
    if len > 1.0 {
        (x / len, y / len)
    } else {
        (x, y)
    }
}

/// Rescale magnitudes: below the deadzone is zero, above it the remaining
/// range is stretched back to 0..=1 (deadzone compensation), then the
/// response curve is applied per axis while keeping the vector in-circle.
fn shape_stick(x: f32, y: f32, deadzone: f32, curve: f32) -> (f32, f32) {
    let len = (x * x + y * y).sqrt();
    if len <= deadzone || len == 0.0 {
        return (0.0, 0.0);
    }
    let scaled = ((len - deadzone) / (1.0 - deadzone).max(f32::EPSILON)).min(1.0);
    let shaped = scaled.powf(curve);
    let factor = shaped / len;
    clamp_stick(x * factor, y * factor)
}

/// Mouse-driven right stick: accumulates raw deltas, decays to centre when
/// the mouse stops, and shapes through deadzone + curve.
#[derive(Debug, Clone, Copy)]
pub struct MouseStick {
    x: f32,
    y: f32,
}

impl MouseStick {
    pub fn new() -> Self {
        Self { x: 0.0, y: 0.0 }
    }

    pub fn reset(&mut self) {
        self.x = 0.0;
        self.y = 0.0;
    }

    pub fn add_delta(&mut self, dx: i32, dy: i32, sensitivity: f32) {
        // Screen Y grows downward; stick Y grows upward.
        self.x += dx as f32 * sensitivity;
        self.y -= dy as f32 * sensitivity;
        let (x, y) = clamp_stick(self.x, self.y);
        self.x = x;
        self.y = y;
    }

    /// Advance return-to-centre by `dt_ms`; exponential decay with the
    /// profile's half-life so long pauses always settle exactly at centre
    /// once the shaped magnitude falls below a tiny epsilon.
    pub fn tick(&mut self, dt_ms: u32, half_life_ms: u32) {
        if dt_ms == 0 || half_life_ms == 0 {
            return;
        }
        let factor = 0.5_f32.powf(dt_ms as f32 / half_life_ms as f32);
        self.x *= factor;
        self.y *= factor;
        if self.x.abs() < 0.001 {
            self.x = 0.0;
        }
        if self.y.abs() < 0.001 {
            self.y = 0.0;
        }
    }

    pub fn position(&self, profile: &InputProfile) -> (f32, f32) {
        shape_stick(self.x, self.y, profile.mouse_deadzone, profile.mouse_curve)
    }

    pub fn raw(&self) -> (f32, f32) {
        (self.x, self.y)
    }
}

impl Default for MouseStick {
    fn default() -> Self {
        Self::new()
    }
}

/// The panic chord (Ctrl+Alt+F10) is checked before any profile binding and
/// can never be remapped. `f10` is the F10 virtual key currently held.
pub fn is_panic_chord(control: bool, alt: bool, f10: bool) -> bool {
    control && alt && f10
}

/// Build a PadState from the set of currently held sources ("key:KeyW",
/// "mouse:left", ...), the mouse stick, and an already-merged physical pad
/// (Phase 3b; `PadState::default()` when no pad is connected). Opposite
/// directions cancel arithmetically; keyboard and pad feed one pad at once:
/// buttons union, triggers take the max, sticks take the stronger vector.
pub fn build_state(
    held: &HashSet<String>,
    mouse: &MouseStick,
    profile: &InputProfile,
    physical: PadState,
) -> PadState {
    let mut state = physical;
    let (mut lx, mut ly, mut rx, mut ry) = (0.0f32, 0.0f32, 0.0f32, 0.0f32);
    let mut mouse_used = false;

    for source in held {
        let Some(target) = profile.target_for(source) else {
            continue;
        };
        if let Some(bit) = button_bit(target) {
            state.buttons |= bit;
            continue;
        }
        match target {
            "LT" => state.left_trigger = 255,
            "RT" => state.right_trigger = 255,
            "LeftStickUp" => ly += 1.0,
            "LeftStickDown" => ly -= 1.0,
            "LeftStickLeft" => lx -= 1.0,
            "LeftStickRight" => lx += 1.0,
            "RightStickUp" => {
                ry += 1.0;
                mouse_used = true;
            }
            "RightStickDown" => {
                ry -= 1.0;
                mouse_used = true;
            }
            "RightStickLeft" => {
                rx -= 1.0;
                mouse_used = true;
            }
            "RightStickRight" => {
                rx += 1.0;
                mouse_used = true;
            }
            _ => {}
        }
    }

    let (klx, kly) = clamp_stick(lx, ly);
    state.left_x = stronger(state.left_x, klx);
    state.left_y = stronger(state.left_y, kly);
    let (state_lx, state_ly) = clamp_stick(state.left_x, state.left_y);
    state.left_x = state_lx;
    state.left_y = state_ly;

    // Digital right-stick keys (I/J/K/L) are absolute and win while held;
    // otherwise the shaped mouse position drives the stick.
    let (mx, my) = mouse.position(profile);
    let (final_rx, final_ry) = if mouse_used {
        clamp_stick(rx, ry)
    } else {
        (mx, my)
    };
    state.right_x = stronger(state.right_x, final_rx);
    state.right_y = stronger(state.right_y, final_ry);
    let (frx, fry) = clamp_stick(state.right_x, state.right_y);
    state.right_x = frx;
    state.right_y = fry;
    state
}

fn stronger(current: f32, candidate: f32) -> f32 {
    if candidate.abs() > current.abs() {
        candidate
    } else {
        current
    }
}

/// Merge two pad states (keyboard/mouse already built + physical pad):
/// buttons union, triggers max, each stick takes the stronger vector.
pub fn merge(a: PadState, b: PadState) -> PadState {
    let (lx, ly) = clamp_stick(stronger(a.left_x, b.left_x), stronger(a.left_y, b.left_y));
    // stronger() per axis can mix axes from two sources; re-clamp keeps it
    // in-circle, and when one source clearly dominates both axes it wins.
    let (rx, ry) = clamp_stick(stronger(a.right_x, b.right_x), stronger(a.right_y, b.right_y));
    PadState {
        buttons: a.buttons | b.buttons,
        left_x: lx,
        left_y: ly,
        right_x: rx,
        right_y: ry,
        left_trigger: a.left_trigger.max(b.left_trigger),
        right_trigger: a.right_trigger.max(b.right_trigger),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::services::input::profile::InputProfile;

    fn held(names: &[&str]) -> HashSet<String> {
        names.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn opposite_directions_cancel() {
        let p = InputProfile::default_profile();
        let s = build_state(&held(&["key:KeyA", "key:KeyD"]), &MouseStick::new(), &p, PadState::default());
        assert_eq!((s.left_x, s.left_y), (0.0, 0.0));
        let s = build_state(&held(&["key:KeyW", "key:KeyS"]), &MouseStick::new(), &p, PadState::default());
        assert_eq!((s.left_y), 0.0);
    }

    #[test]
    fn diagonals_stay_inside_the_circle() {
        let p = InputProfile::default_profile();
        let s = build_state(&held(&["key:KeyW", "key:KeyD"]), &MouseStick::new(), &p, PadState::default());
        let len = (s.left_x * s.left_x + s.left_y * s.left_y).sqrt();
        assert!(len <= 1.0 + 1e-6, "len {len}");
        assert!(s.left_x > 0.7 && s.left_y > 0.7);
    }

    #[test]
    fn buttons_and_triggers_follow_the_default_profile() {
        let p = InputProfile::default_profile();
        let s = build_state(
            &held(&["key:Space", "key:ControlLeft", "mouse:left", "mouse:right", "key:Escape"]),
            &MouseStick::new(),
            &p,
            PadState::default(),
        );
        assert_ne!(s.buttons & btn::A, 0);
        assert_ne!(s.buttons & btn::B, 0);
        assert_ne!(s.buttons & btn::START, 0);
        assert_eq!(s.right_trigger, 255);
        assert_eq!(s.left_trigger, 255);
    }

    #[test]
    fn panic_chord_requires_all_three() {
        assert!(is_panic_chord(true, true, true));
        assert!(!is_panic_chord(true, false, true));
        assert!(!is_panic_chord(false, true, true));
        assert!(!is_panic_chord(true, true, false));
    }

    #[test]
    fn mouse_stick_deadzone_curve_and_return_to_centre() {
        let p = InputProfile::default_profile();
        let mut mouse = MouseStick::new();
        // Tiny motion inside the deadzone: no deflection.
        mouse.add_delta(2, 0, p.mouse_sensitivity);
        assert_eq!(mouse.position(&p), (0.0, 0.0));
        // Large motion saturates.
        mouse.add_delta(4000, 0, p.mouse_sensitivity);
        let (x, _) = mouse.position(&p);
        assert!(x > 0.9, "x {x}");
        // Stopping: decays back to exact centre.
        for _ in 0..50 {
            mouse.tick(100, p.mouse_return_half_life_ms);
        }
        assert_eq!(mouse.raw(), (0.0, 0.0));
        assert_eq!(mouse.position(&p), (0.0, 0.0));
    }

    #[test]
    fn mouse_up_is_stick_up() {
        let p = InputProfile::default_profile();
        let mut mouse = MouseStick::new();
        mouse.add_delta(0, -4000, p.mouse_sensitivity);
        let (_, y) = mouse.position(&p);
        assert!(y > 0.9, "y {y}");
    }

    #[test]
    fn physical_and_keyboard_merge_predictably() {
        let p = InputProfile::default_profile();
        let physical = PadState { buttons: btn::X, left_x: 0.5, ..PadState::default() };
        let s = build_state(&held(&["key:Space"]), &MouseStick::new(), &p, physical);
        assert_ne!(s.buttons & btn::X, 0);
        assert_ne!(s.buttons & btn::A, 0);
        assert_eq!(s.left_x, 0.5);
    }

    #[test]
    fn merge_unions_buttons_and_takes_stronger_stick() {
        let a = PadState { buttons: btn::A, left_x: 0.2, right_trigger: 10, ..PadState::default() };
        let b = PadState { buttons: btn::B, left_x: -0.9, right_trigger: 200, ..PadState::default() };
        let m = merge(a, b);
        assert_eq!(m.buttons, btn::A | btn::B);
        assert_eq!(m.left_x, -0.9);
        assert_eq!(m.right_trigger, 200);
    }
}
