//! Process launching. Executables are always spawned from paths stored in the
//! database — the frontend never supplies a command string to execute.

use std::ffi::c_void;
use std::iter::once;
use std::path::Path;
use std::process::{Command, Stdio};

use windows::Win32::Foundation::HWND;
use windows::Win32::UI::Shell::ShellExecuteW;
use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
use windows::core::PCWSTR;

use crate::error::{AppError, AppResult};

const ERROR_ELEVATION_REQUIRED: i32 = 740;

fn to_wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain(once(0)).collect()
}

/// Launch via ShellExecuteW so Windows shows the UAC prompt for `runas`.
fn launch_elevated(exe: &Path, args: &[String]) -> AppResult<()> {
    let file = to_wide(&exe.to_string_lossy());
    let parameters = to_wide(&args.join(" "));
    let verb = to_wide("runas");

    // SAFETY: all wide strings are local, nul-terminated and live until the
    // synchronous ShellExecuteW call returns.
    unsafe {
        let result = ShellExecuteW(
            Some(HWND::default()),
            PCWSTR(verb.as_ptr()),
            PCWSTR(file.as_ptr()),
            PCWSTR(parameters.as_ptr()),
            PCWSTR::null(),
            SW_SHOWNORMAL,
        );
        if result.0.cast::<c_void>().is_null() || result.0 as isize <= 32 {
            return Err(AppError::internal(
                "Windows could not start the game with administrator rights",
            ));
        }
    }
    Ok(())
}

/// Spawn a game detached from Stash. Returns the PID when Stash can watch it.
pub fn launch_exe(
    exe: &Path,
    working_dir: Option<&Path>,
    args: &[String],
    run_as_admin: bool,
) -> AppResult<Option<u32>> {
    if run_as_admin {
        launch_elevated(exe, args)?;
        return Ok(None);
    }

    match Command::new(exe)
        .args(args)
        .current_dir(working_dir.unwrap_or_else(|| {
            exe.parent().unwrap_or_else(|| Path::new(std::path::MAIN_SEPARATOR_STR))
        }))
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
    {
        Ok(child) => Ok(Some(child.id())),
        Err(error) if error.raw_os_error() == Some(ERROR_ELEVATION_REQUIRED) => {
            launch_elevated(exe, args)?;
            Ok(None)
        }
        Err(error) => Err(AppError::internal(format!(
            "Could not launch {}: {error}",
            exe.display()
        ))),
    }
}
