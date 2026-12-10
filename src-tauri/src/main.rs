// Prevents an extra console window on Windows in release. DO NOT REMOVE.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    if let Err(err) = stash_lib::run() {
        // Setup failures are rare and happen before the UI exists, so stderr is
        // the only channel available to report them.
        eprintln!("Stash failed to start: {err}");
    }
}
