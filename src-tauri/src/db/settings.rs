use std::collections::HashMap;

use rusqlite::Connection;
use serde_json::Value;

use crate::error::AppResult;

pub fn all(conn: &Connection) -> AppResult<HashMap<String, Value>> {
    let mut stmt = conn.prepare("SELECT key, value FROM settings")?;
    let rows = stmt.query_map([], |row| {
        let key: String = row.get(0)?;
        let raw: String = row.get(1)?;
        let value: Value = serde_json::from_str(&raw).unwrap_or(Value::Null);
        Ok((key, value))
    })?;

    let mut settings = HashMap::new();
    for row in rows {
        let (key, value) = row?;
        settings.insert(key, value);
    }
    Ok(settings)
}

pub fn set_many(conn: &mut Connection, patch: &HashMap<String, Value>) -> AppResult<()> {
    let tx = conn.transaction()?;
    for (key, value) in patch {
        let encoded = serde_json::to_string(value)?;
        tx.execute(
            "INSERT INTO settings (key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            rusqlite::params![key, encoded],
        )?;
    }
    tx.commit()?;
    Ok(())
}

/// Remove legacy `spotify*` rows. The Spotify integration was removed from
/// the app, but OAuth tokens issued back then were stored in plaintext in
/// this table (and copied into every daily backup). They are dead
/// credentials now - purge them so they stop persisting. Returns rows deleted.
pub fn purge_legacy_spotify(conn: &Connection) -> AppResult<usize> {
    let removed = conn.execute("DELETE FROM settings WHERE key LIKE 'spotify%'", [])?;
    Ok(removed)
}

/// Defaults returned to the frontend when a key has never been set.
pub fn defaults() -> HashMap<String, Value> {
    let mut map = HashMap::new();
    map.insert("closeHidesToTray".into(), Value::Bool(true));
    map.insert("startMinimized".into(), Value::Bool(false));
    map.insert("startWithWindows".into(), Value::Bool(false));
    map.insert("trayNoticeShown".into(), Value::Bool(false));
    map.insert("windowOnLaunch".into(), Value::String("minimizeToTray".into()));
    map.insert("restoreOnGameClose".into(), Value::Bool(true));
    map.insert("trackOutsideLaunches".into(), Value::Bool(false));
    map.insert("bigPictureOnController".into(), Value::Bool(false));
    map.insert("buttonGlyphs".into(), Value::String("auto".into()));
    map.insert("vibration".into(), Value::Bool(true));
    map.insert("interfaceSounds".into(), Value::Bool(true));
    map.insert("newsEnabled".into(), Value::Bool(true));
    map.insert("newsOfficialOnly".into(), Value::Bool(true));
    map.insert("newsRefreshMinutes".into(), Value::from(360));
    map.insert("defaultSort".into(), Value::String("recent".into()));
    map.insert("showHidden".into(), Value::Bool(false));
    map
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn purge_removes_only_spotify_rows() {
        let conn = Connection::open_in_memory().expect("in-memory db");
        conn.execute_batch(
            "CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);",
        )
        .expect("create table");
        for (key, value) in [
            ("spotifyAccessToken", "\"tok\""),
            ("spotifyRefreshToken", "\"ref\""),
            ("theme", "\"dark\""),
        ] {
            conn.execute(
                "INSERT INTO settings (key, value) VALUES (?1, ?2)",
                rusqlite::params![key, value],
            )
            .expect("insert");
        }
        assert_eq!(purge_legacy_spotify(&conn).expect("purge"), 2);
        let remaining: Vec<String> = {
            let mut stmt = conn.prepare("SELECT key FROM settings").expect("prepare");
            let rows = stmt.query_map([], |row| row.get(0)).expect("query");
            rows.map(|row| row.expect("row")).collect()
        };
        assert_eq!(remaining, vec!["theme".to_string()]);
        // Idempotent: a second purge finds nothing.
        assert_eq!(purge_legacy_spotify(&conn).expect("purge again"), 0);
    }
}
