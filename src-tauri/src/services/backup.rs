//! Daily database backups, keeping the last five.

use std::path::{Path, PathBuf};

use rusqlite::Connection;
use tracing::warn;

use crate::error::AppResult;

const KEEP: usize = 5;

fn prune(backups: &Path) -> std::io::Result<()> {
    let mut files: Vec<(std::time::SystemTime, PathBuf)> = std::fs::read_dir(backups)?
        .filter_map(Result::ok)
        .filter(|entry| {
            entry
                .path()
                .extension()
                .is_some_and(|ext| ext.eq_ignore_ascii_case("db"))
        })
        .filter_map(|entry| {
            let modified = entry.metadata().ok()?.modified().ok()?;
            Some((modified, entry.path()))
        })
        .collect();
    files.sort_by_key(|(modified, _)| *modified);
    while files.len() > KEEP {
        let (_, path) = files.remove(0);
        let _ = std::fs::remove_file(path);
    }
    Ok(())
}

/// Copy the live database once per day using `VACUUM INTO`, which produces a
/// consistent snapshot even while WAL is active.
pub fn backup_if_needed(conn: &Connection, data_dir: &Path) -> AppResult<Option<PathBuf>> {
    let backups = data_dir.join("backups");
    std::fs::create_dir_all(&backups)?;
    let today = chrono::Local::now().format("%Y-%m-%d").to_string();
    let target = backups.join(format!("stash-{today}.db"));
    if target.exists() {
        return Ok(None);
    }

    let escaped = target.to_string_lossy().replace('\'', "''");
    conn.execute_batch(&format!("VACUUM INTO '{escaped}'"))?;
    if let Err(error) = prune(&backups) {
        warn!(%error, "could not prune old backups");
    }
    Ok(Some(target))
}
