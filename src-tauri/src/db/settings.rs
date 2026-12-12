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
