//! SteamGridDB API key storage.
//!
//! The key lives in Windows Credential Manager through the `keyring` crate.
//! Only if that fails is it written to the settings table, as the spec allows.
//! The key is never logged and never leaves the process except as an
//! Authorization header to steamgriddb.com.
//!
//! If the user has no key of their own, `load` falls back to the developer
//! key bundled at compile time (see `bundled_key`), so artwork works out of
//! the box. A user key always wins over the bundled one.

use keyring::Entry;
use rusqlite::Connection;
use serde::Serialize;
use serde_json::Value;

use crate::error::AppResult;

const SERVICE: &str = "com.ckay.stash";
const ACCOUNT: &str = "steamgriddb-api-key";
/// Fallback settings row, used only when the credential manager is unavailable.
pub const FALLBACK_KEY: &str = "sgdbApiKeyFallback";

fn entry() -> Result<Entry, keyring::Error> {
    Entry::new(SERVICE, ACCOUNT)
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KeyStatus {
    pub has_key: bool,
    pub source: Option<String>,
}

fn fallback_read(conn: &Connection) -> Option<String> {
    conn.query_row(
        "SELECT value FROM settings WHERE key = ?1",
        [FALLBACK_KEY],
        |row| row.get::<_, String>(0),
    )
    .ok()
    .and_then(|raw| serde_json::from_str::<Value>(&raw).ok())
    .and_then(|value| value.as_str().map(str::to_string))
    .filter(|key| !key.is_empty())
}

/// The developer key bundled at compile time, if the build provided one.
/// `build.rs` forwards `STASH_SGDB_API_KEY` (the `STEAMGRIDDB_API_KEY`
/// GitHub secret in CI) as `STASH_SGDB_BUNDLED_KEY`; builds made without the
/// variable simply have no bundled key and stay bring-your-own-key.
fn bundled_key() -> Option<String> {
    clean_bundled(option_env!("STASH_SGDB_BUNDLED_KEY"))
}

fn clean_bundled(raw: Option<&str>) -> Option<String> {
    raw.map(str::trim)
        .filter(|key| !key.is_empty())
        .map(str::to_string)
}

/// Read the key: credential manager first, settings fallback second, and the
/// bundled compile-time key last.
pub fn load(conn: &Connection) -> Option<String> {
    if let Ok(entry) = entry()
        && let Ok(key) = entry.get_password()
        && !key.is_empty()
    {
        return Some(key);
    }
    fallback_read(conn).or_else(bundled_key)
}

pub fn status(conn: &Connection) -> KeyStatus {
    if let Ok(entry) = entry()
        && entry.get_password().is_ok_and(|key| !key.is_empty())
    {
        return KeyStatus {
            has_key: true,
            source: Some("keyring".into()),
        };
    }
    match fallback_read(conn) {
        Some(_) => KeyStatus {
            has_key: true,
            source: Some("settings".into()),
        },
        None if bundled_key().is_some() => KeyStatus {
            has_key: true,
            source: Some("bundled".into()),
        },
        None => KeyStatus {
            has_key: false,
            source: None,
        },
    }
}

/// Store a key. Returns where it was stored ("keyring" or "settings").
pub fn store(conn: &Connection, key: &str) -> AppResult<&'static str> {
    let stored_in_keyring = entry()
        .and_then(|entry| entry.set_password(key))
        .is_ok();

    if stored_in_keyring {
        // Drop any stale fallback copy so only one source can be read.
        conn.execute("DELETE FROM settings WHERE key = ?1", [FALLBACK_KEY])?;
        return Ok("keyring");
    }

    tracing::warn!("credential manager unavailable; storing the SteamGridDB key in settings");
    let encoded = serde_json::to_string(key)?;
    conn.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        rusqlite::params![FALLBACK_KEY, encoded],
    )?;
    Ok("settings")
}

/// Steam Web API key (optional, for real achievements). Same storage rules
/// as the SteamGridDB key, but with its own credential-manager account.
const STEAM_ACCOUNT: &str = "steam-api-key";
pub const STEAM_FALLBACK_KEY: &str = "steamApiKeyFallback";

fn steam_entry() -> Result<Entry, keyring::Error> {
    Entry::new(SERVICE, STEAM_ACCOUNT)
}

fn steam_fallback_read(conn: &Connection) -> Option<String> {
    conn.query_row(
        "SELECT value FROM settings WHERE key = ?1",
        [STEAM_FALLBACK_KEY],
        |row| row.get::<_, String>(0),
    )
    .ok()
    .and_then(|raw| serde_json::from_str::<Value>(&raw).ok())
    .and_then(|value| value.as_str().map(str::to_string))
    .filter(|key| !key.is_empty())
}

pub fn load_steam(conn: &Connection) -> Option<String> {
    if let Ok(entry) = steam_entry()
        && let Ok(key) = entry.get_password()
        && !key.is_empty()
    {
        return Some(key);
    }
    steam_fallback_read(conn)
}

pub fn steam_status(conn: &Connection) -> KeyStatus {
    if let Ok(entry) = steam_entry()
        && entry.get_password().is_ok_and(|key| !key.is_empty())
    {
        return KeyStatus { has_key: true, source: Some("keyring".into()) };
    }
    match steam_fallback_read(conn) {
        Some(_) => KeyStatus { has_key: true, source: Some("settings".into()) },
        None => KeyStatus { has_key: false, source: None },
    }
}

pub fn store_steam(conn: &Connection, key: &str) -> AppResult<&'static str> {
    let stored = steam_entry().and_then(|entry| entry.set_password(key)).is_ok();
    if stored {
        conn.execute("DELETE FROM settings WHERE key = ?1", [STEAM_FALLBACK_KEY])?;
        return Ok("keyring");
    }
    tracing::warn!("credential manager unavailable; storing the Steam key in settings");
    let encoded = serde_json::to_string(key)?;
    conn.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        rusqlite::params![STEAM_FALLBACK_KEY, encoded],
    )?;
    Ok("settings")
}

pub fn clear(conn: &Connection) -> AppResult<()> {
    if let Ok(entry) = entry() {
        let _ = entry.delete_credential();
    }
    conn.execute("DELETE FROM settings WHERE key = ?1", [FALLBACK_KEY])?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::clean_bundled;

    #[test]
    fn bundled_key_is_trimmed_and_empty_means_none() {
        assert_eq!(clean_bundled(Some("abc")), Some("abc".to_string()));
        assert_eq!(clean_bundled(Some("  abc  ")), Some("abc".to_string()));
        assert_eq!(clean_bundled(Some("")), None);
        assert_eq!(clean_bundled(Some("   ")), None);
        assert_eq!(clean_bundled(None), None);
    }
}
