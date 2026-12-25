fn main() {
    // Forward the optional bundled SteamGridDB key (set from the
    // STEAMGRIDDB_API_KEY GitHub secret in CI, or locally in the shell) into
    // the rustc invocation. Going through cargo:rustc-env (rather than
    // reading the variable directly in the lib) means changing it actually
    // invalidates the cached build instead of silently shipping a stale,
    // keyless binary.
    println!("cargo:rerun-if-env-changed=STASH_SGDB_API_KEY");
    if let Ok(key) = std::env::var("STASH_SGDB_API_KEY") {
        let key = key.trim();
        if !key.is_empty() {
            println!("cargo:rustc-env=STASH_SGDB_BUNDLED_KEY={key}");
        }
    }
    tauri_build::build()
}
