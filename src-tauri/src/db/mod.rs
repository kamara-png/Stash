pub mod artwork;
pub mod collections;
pub mod games;
pub mod migrations;
pub mod news;
pub mod playtime;
pub mod settings;

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::Connection;
use tracing::warn;

use crate::error::AppResult;

/// A single SQLite connection guarded by a mutex. SQLite writes are serialised
/// anyway, and commands are short, so one connection is plenty and avoids
/// sharing complexity between the watcher and the command handlers.
pub struct Db {
    pub conn: Connection,
}

/// Shared handle used by commands and background tasks.
pub type SharedDb = Arc<Mutex<Db>>;

fn open_connection(path: &Path) -> AppResult<Connection> {
    let mut conn = Connection::open(path)?;
    conn.pragma_update(None, "journal_mode", "WAL")?;
    conn.pragma_update(None, "foreign_keys", "ON")?;
    conn.pragma_update(None, "busy_timeout", 5_000)?;
    migrations::run(&mut conn)?;
    Ok(conn)
}

fn newest_backup(data_dir: &Path) -> Option<PathBuf> {
    let backups = data_dir.join("backups");
    let mut candidates: Vec<(SystemTime, PathBuf)> = fs::read_dir(backups)
        .ok()?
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
    candidates.sort_by_key(|(time, _)| *time);
    candidates.pop().map(|(_, path)| path)
}

/// Open the database, recovering from a corrupted file by moving it aside and
/// restoring the newest backup (or starting fresh if none exists).
pub fn open(data_dir: &Path) -> AppResult<Db> {
    fs::create_dir_all(data_dir)?;
    let db_path = data_dir.join("stash.db");

    match open_connection(&db_path) {
        Ok(conn) => Ok(Db { conn }),
        Err(original) => {
            warn!(error = %original, "database failed to open; attempting recovery");

            let stamp = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_secs();
            let quarantined = data_dir.join(format!("stash.db.corrupt-{stamp}"));
            if db_path.exists() {
                fs::rename(&db_path, &quarantined)?;
            }

            if let Some(backup) = newest_backup(data_dir) {
                fs::copy(&backup, &db_path)?;
                if let Ok(conn) = open_connection(&db_path) {
                    warn!(?quarantined, ?backup, "database restored from backup");
                    return Ok(Db { conn });
                }
            }

            // Backup missing or also corrupt: start with an empty database.
            if db_path.exists() {
                fs::remove_file(&db_path)?;
            }
            warn!(?quarantined, "starting with a fresh database");
            Ok(Db {
                conn: open_connection(&db_path)?,
            })
        }
    }
}
