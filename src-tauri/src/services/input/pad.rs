//! Virtual Xbox 360 pad backend. Talks to the VIIPER daemon over its public
//! TCP API with the MIT `viiper-client` crate. The GPL-3.0 VIIPER server is a
//! separate process Stash launches or attaches to; no VIIPER server code is
//! linked into Stash.

use std::net::SocketAddr;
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

/// Try to reach a running VIIPER daemon; otherwise look for the bundled or
/// user-installed executable and start it. Returns Ok once `ping` succeeds.
/// Never installs anything and never elevates.
pub fn ensure_viiper_server(addr: SocketAddr, candidates: &[std::path::PathBuf]) -> Result<(), String> {
    if ViiperPad::ping(addr).is_ok() {
        return Ok(());
    }
    for exe in candidates {
        if !exe.is_file() {
            continue;
        }
        let spawned = std::process::Command::new(exe)
            .arg("server")
            .arg("--api.addr")
            .arg(addr.to_string())
            .arg("--update-notify=none")
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .spawn();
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
}
