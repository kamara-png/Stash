//! SteamGridDB API key storage.
//!
//! The key lives in Windows Credential Manager through the `keyring` crate.
//! Only if that fails is it written to the settings table, as the spec allows.
//! The key is never logged and never leaves the process except as an
//! Authorization header to steamgriddb.com.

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

/// Read the key: credential manager first, settings fallback second.
pub fn load(conn: &Connection) -> Option<String> {
    if let Ok(entry) = entry()
        && let Ok(key) = entry.get_password()
        && !key.is_empty()
    {
        return Some(key);
    }
    fallback_read(conn)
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
