//! Per-game Stash Input profiles: pure data, serde for the JSON stored in
//! `games.input_profile`. Bindings are named sources ("key:KeyW",
//! "mouse:left") mapped to named controller targets ("A", "LeftStickUp").
//! Profiles never contain typed text, only binding names.

use serde::{Deserialize, Serialize};
use std::collections::HashSet;

pub const PANIC_CHORD: &str = "Ctrl+Alt+F10";

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Binding {
    pub source: String,
    pub target: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InputProfile {
    pub bindings: Vec<Binding>,
    /// Mouse delta to right-stick deflection scale.
    pub mouse_sensitivity: f32,
    /// 0..0.9, compensated (scaled out) after the stick position is built.
    pub mouse_deadzone: f32,
    /// Response-curve exponent, 0.5..3.0 (1.0 = linear).
    pub mouse_curve: f32,
    /// How fast the right stick returns to centre per second, 0..1 fraction
    /// retained per 100 ms tick equivalent; stored as a half-life in ms.
    pub mouse_return_half_life_ms: u32,
    /// Physical pad handling: "off", "virtual" (pad feeds the same virtual
    /// Xbox pad as the keyboard), or "keys" (pad presses send keyboard keys).
    #[serde(default = "default_physical_mode")]
    pub physical_mode: String,
    /// Analogue stick deadzone for physical pads, 0..0.9.
    #[serde(default)]
    pub pad_deadzone: f32,
    /// Guided per-controller remapping: pad sources ("pad:South", "pad:LT")
    /// to Xbox targets, keyed by the controller name gilrs reported.
    #[serde(default)]
    pub pad_mappings: Vec<PadMapping>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PadMapping {
    pub device: String,
    pub bindings: Vec<Binding>,
}

fn default_physical_mode() -> String {
    "virtual".to_string()
}

impl InputProfile {
    pub fn default_profile() -> Self {
        let pairs: &[(&str, &str)] = &[
            ("key:KeyW", "LeftStickUp"),
            ("key:KeyA", "LeftStickLeft"),
            ("key:KeyS", "LeftStickDown"),
            ("key:KeyD", "LeftStickRight"),
            ("key:KeyI", "RightStickUp"),
            ("key:KeyJ", "RightStickLeft"),
            ("key:KeyK", "RightStickDown"),
            ("key:KeyL", "RightStickRight"),
            ("key:ArrowUp", "DpadUp"),
            ("key:ArrowDown", "DpadDown"),
            ("key:ArrowLeft", "DpadLeft"),
            ("key:ArrowRight", "DpadRight"),
            ("key:Space", "A"),
            ("key:ControlLeft", "B"),
            ("key:KeyE", "X"),
            ("key:KeyR", "Y"),
            ("key:KeyQ", "LB"),
            ("key:KeyF", "RB"),
            ("mouse:right", "LT"),
            ("mouse:left", "RT"),
            ("key:ShiftLeft", "L3"),
            ("mouse:middle", "R3"),
            ("key:Escape", "Start"),
            ("key:Tab", "Back"),
        ];
        Self {
            bindings: pairs
                .iter()
                .map(|(source, target)| Binding {
                    source: source.to_string(),
                    target: target.to_string(),
                })
                .collect(),
            mouse_sensitivity: 0.0035,
            mouse_deadzone: 0.12,
            mouse_curve: 1.4,
            mouse_return_half_life_ms: 90,
            physical_mode: "virtual".to_string(),
            pad_deadzone: 0.15,
            pad_mappings: Vec::new(),
        }
    }

    /// Drop bindings with unknown sources/targets and duplicates, and clamp
    /// the mouse tuning values into sane ranges. Returns the cleaned profile.
    pub fn sanitized(&self) -> Self {
        let mut seen_sources: HashSet<&str> = HashSet::new();
        let bindings = self
            .bindings
            .iter()
            .filter(|b| is_known_source(&b.source) && is_known_target(&b.target))
            .filter(|b| seen_sources.insert(b.source.as_str()))
            .cloned()
            .collect();
        Self {
            bindings,
            mouse_sensitivity: self.mouse_sensitivity.clamp(0.0001, 0.05),
            mouse_deadzone: self.mouse_deadzone.clamp(0.0, 0.9),
            mouse_curve: self.mouse_curve.clamp(0.5, 3.0),
            mouse_return_half_life_ms: self.mouse_return_half_life_ms.clamp(20, 2000),
            physical_mode: match self.physical_mode.as_str() {
                "off" | "keys" => self.physical_mode.clone(),
                _ => "virtual".to_string(),
            },
            pad_deadzone: self.pad_deadzone.clamp(0.0, 0.9),
            pad_mappings: self
                .pad_mappings
                .iter()
                .map(|m| PadMapping {
                    device: m.device.clone(),
                    bindings: m
                        .bindings
                        .iter()
                        .filter(|b| {
                        is_known_pad_source(&b.source)
                            && (is_known_target(&b.target)
                                || b.target
                                    .strip_prefix("key:")
                                    .is_some_and(is_known_key_code))
                    })
                        .cloned()
                        .collect(),
                })
                .collect(),
        }
    }

    pub fn target_for(&self, source: &str) -> Option<&str> {
        self.bindings
            .iter()
            .find(|b| b.source == source)
            .map(|b| b.target.as_str())
    }

    pub fn set_binding(&mut self, target: &str, source: &str) {
        if target == PANIC_CHORD || source == PANIC_CHORD {
            return; // the panic chord is never remappable
        }
        self.bindings.retain(|b| b.target != target && b.source != source);
        self.bindings.push(Binding {
            source: source.to_string(),
            target: target.to_string(),
        });
    }
}

pub const BUTTON_TARGETS: &[&str] = &[
    "A", "B", "X", "Y", "LB", "RB", "LT", "RT", "L3", "R3", "Start", "Back",
    "DpadUp", "DpadDown", "DpadLeft", "DpadRight",
];

pub const AXIS_TARGETS: &[&str] = &[
    "LeftStickUp",
    "LeftStickDown",
    "LeftStickLeft",
    "LeftStickRight",
    "RightStickUp",
    "RightStickDown",
    "RightStickLeft",
    "RightStickRight",
];

pub fn is_known_target(target: &str) -> bool {
    BUTTON_TARGETS.contains(&target) || AXIS_TARGETS.contains(&target)
}

pub const PAD_SOURCES: &[&str] = &[
    "pad:South", "pad:East", "pad:West", "pad:North", "pad:LB", "pad:RB", "pad:LT", "pad:RT",
    "pad:L3", "pad:R3", "pad:Start", "pad:Back", "pad:DpadUp", "pad:DpadDown", "pad:DpadLeft",
    "pad:DpadRight", "pad:LeftStickUp", "pad:LeftStickDown", "pad:LeftStickLeft",
    "pad:LeftStickRight", "pad:RightStickUp", "pad:RightStickDown", "pad:RightStickLeft",
    "pad:RightStickRight",
];

pub fn is_known_pad_source(source: &str) -> bool {
    PAD_SOURCES.contains(&source)
}

pub fn is_known_source(source: &str) -> bool {
    if source == "mouse:left" || source == "mouse:right" || source == "mouse:middle" {
        return true;
    }
    source
        .strip_prefix("key:")
        .is_some_and(is_known_key_code)
}

/// KeyboardEvent.code names the hook layer can produce (VK table in hook.rs).
pub fn is_known_key_code(code: &str) -> bool {
    matches!(
        code,
        "Escape" | "Tab" | "Space" | "Backspace" | "Enter" | "ShiftLeft" | "ShiftRight"
            | "ControlLeft" | "ControlRight" | "AltLeft" | "AltRight" | "MetaLeft"
            | "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight" | "Home" | "End"
            | "PageUp" | "PageDown" | "Insert" | "Delete" | "CapsLock"
    ) || (code.len() == 4
        && code.starts_with("Key")
        && code[3..].chars().all(|c| c.is_ascii_uppercase()))
        || (code.len() == 6
            && code.starts_with("Digit")
            && code[5..].chars().all(|c| c.is_ascii_digit()))
        || (code.len() == 3
            && code.starts_with("F")
            && code[1..].parse::<u32>().is_ok_and(|n| (1..=12).contains(&n)))
}

/// Parse the stored profile JSON, falling back to the default profile on any
/// problem so a corrupt row can never break launching.
pub fn parse_or_default(raw: Option<&str>) -> InputProfile {
    raw.and_then(|text| serde_json::from_str::<InputProfile>(text).ok())
        .map(|p| p.sanitized())
        .unwrap_or_else(|| InputProfile::default_profile().sanitized())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_profile_matches_the_spec_table() {
        let p = InputProfile::default_profile();
        assert_eq!(p.target_for("key:KeyW"), Some("LeftStickUp"));
        assert_eq!(p.target_for("key:Space"), Some("A"));
        assert_eq!(p.target_for("key:ControlLeft"), Some("B"));
        assert_eq!(p.target_for("key:KeyE"), Some("X"));
        assert_eq!(p.target_for("key:KeyR"), Some("Y"));
        assert_eq!(p.target_for("key:KeyQ"), Some("LB"));
        assert_eq!(p.target_for("key:KeyF"), Some("RB"));
        assert_eq!(p.target_for("mouse:right"), Some("LT"));
        assert_eq!(p.target_for("mouse:left"), Some("RT"));
        assert_eq!(p.target_for("key:ShiftLeft"), Some("L3"));
        assert_eq!(p.target_for("mouse:middle"), Some("R3"));
        assert_eq!(p.target_for("key:Escape"), Some("Start"));
        assert_eq!(p.target_for("key:Tab"), Some("Back"));
        assert_eq!(p.target_for("key:ArrowUp"), Some("DpadUp"));
        assert_eq!(p.target_for("key:KeyI"), Some("RightStickUp"));
    }

    #[test]
    fn sanitized_drops_unknowns_and_dupes_and_clamps() {
        let mut p = InputProfile::default_profile();
        p.bindings.push(Binding { source: "key:KeyZ".into(), target: "Nope".into() });
        p.bindings.push(Binding { source: "key:KeyW".into(), target: "A".into() });
        p.mouse_deadzone = 5.0;
        let clean = p.sanitized();
        assert!(clean.bindings.iter().all(|b| is_known_target(&b.target)));
        assert_eq!(clean.bindings.iter().filter(|b| b.source == "key:KeyW").count(), 1);
        assert_eq!(clean.mouse_deadzone, 0.9);
    }

    #[test]
    fn panic_chord_can_never_be_bound() {
        let mut p = InputProfile::default_profile();
        p.set_binding(PANIC_CHORD, "key:KeyP");
        assert!(p.target_for("key:KeyP").is_none());
        p.set_binding("A", PANIC_CHORD);
        assert!(!p.bindings.iter().any(|b| b.source == PANIC_CHORD));
    }

    #[test]
    fn corrupt_json_falls_back_to_default() {
        let p = parse_or_default(Some("{not json"));
        assert_eq!(p.target_for("key:KeyW"), Some("LeftStickUp"));
        let p = parse_or_default(None);
        assert_eq!(p.target_for("key:Space"), Some("A"));
    }
}
