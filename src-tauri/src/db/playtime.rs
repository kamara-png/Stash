use std::collections::HashMap;

use chrono::{DateTime, Local, NaiveDate};
use rusqlite::Connection;
use serde::Serialize;

use crate::error::AppResult;

/// Sessions shorter than this are discarded instead of polluting history.
pub const MIN_SESSION_SECS: i64 = 10;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DayPlaytime {
    pub date: String,
    pub secs: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaytimeStats {
    pub total_secs: i64,
    pub session_count: i64,
    pub week_secs: i64,
    pub last_14_days: Vec<DayPlaytime>,
}

#[derive(Debug, Clone)]
pub struct ActiveSessionRow {
    pub id: i64,
    pub game_id: String,
    pub started_at: i64,
    pub last_heartbeat_at: i64,
}

pub fn active_sessions(conn: &Connection) -> AppResult<Vec<ActiveSessionRow>> {
    let mut stmt = conn.prepare(
        "SELECT id, game_id, started_at, last_heartbeat_at
         FROM play_sessions WHERE ended_at IS NULL",
    )?;
    let rows = stmt.query_map([], |row| {
        Ok(ActiveSessionRow {
            id: row.get(0)?,
            game_id: row.get(1)?,
            started_at: row.get(2)?,
            last_heartbeat_at: row.get(3)?,
        })
    })?;
    let mut sessions = Vec::new();
    for row in rows {
        sessions.push(row?);
    }
    Ok(sessions)
}

pub fn active_session_for_game(
    conn: &Connection,
    game_id: &str,
) -> AppResult<Option<ActiveSessionRow>> {
    Ok(active_sessions(conn)?
        .into_iter()
        .find(|session| session.game_id == game_id))
}

pub fn heartbeat(conn: &Connection, id: i64, at: i64) -> AppResult<()> {
    conn.execute(
        "UPDATE play_sessions SET last_heartbeat_at = ?2 WHERE id = ?1 AND ended_at IS NULL",
        rusqlite::params![id, at],
    )?;
    Ok(())
}

/// Close a session. Short sessions are deleted; longer ones are saved and
/// added to the game's totals. Returns true when the session was kept.
pub fn finish(
    conn: &Connection,
    id: i64,
    game_id: &str,
    ended_at: i64,
    duration: i64,
) -> AppResult<bool> {
    let tx = conn.unchecked_transaction()?;
    if duration < MIN_SESSION_SECS {
        tx.execute("DELETE FROM play_sessions WHERE id = ?1", [id])?;
        tx.commit()?;
        return Ok(false);
    }
    tx.execute(
        "UPDATE play_sessions SET ended_at = ?2, duration_secs = ?3 WHERE id = ?1",
        rusqlite::params![id, ended_at, duration],
    )?;
    tx.execute(
        "UPDATE games SET
            total_playtime_secs = total_playtime_secs + ?2,
            last_played_at = ?3,
            updated_at = ?3
         WHERE id = ?1",
        rusqlite::params![game_id, duration, ended_at],
    )?;
    tx.commit()?;
    Ok(true)
}

fn local_date(secs: i64) -> Option<NaiveDate> {
    DateTime::from_timestamp(secs, 0).map(|dt| dt.with_timezone(&Local).date_naive())
}

pub fn stats(conn: &Connection, game_id: &str) -> AppResult<PlaytimeStats> {
    let total_secs: i64 = conn.query_row(
        "SELECT total_playtime_secs FROM games WHERE id = ?1",
        [game_id],
        |row| row.get(0),
    )?;

    let mut stmt = conn.prepare(
        "SELECT started_at, duration_secs FROM play_sessions
         WHERE game_id = ?1 AND duration_secs IS NOT NULL",
    )?;
    let rows = stmt.query_map([game_id], |row| {
        Ok((row.get::<_, i64>(0)?, row.get::<_, i64>(1)?))
    })?;

    let now = Local::now();
    let now_secs = now.timestamp();
    let today = now.date_naive();
    let mut per_day: HashMap<NaiveDate, i64> = HashMap::new();
    let mut session_count = 0i64;
    let mut week_secs = 0i64;

    for row in rows {
        let (started_at, duration) = row?;
        session_count += 1;
        if now_secs - started_at <= 7 * 24 * 3600 {
            week_secs += duration;
        }
        if let Some(date) = local_date(started_at) {
            *per_day.entry(date).or_insert(0) += duration;
        }
    }

    // Oldest day first, ending with today, so the chart reads left to right.
    let last_14_days = (0..14)
        .rev()
        .map(|offset| {
            let date = today - chrono::Days::new(offset);
            DayPlaytime {
                date: date.format("%Y-%m-%d").to_string(),
                secs: per_day.get(&date).copied().unwrap_or(0),
            }
        })
        .collect();

    Ok(PlaytimeStats {
        total_secs,
        session_count,
        week_secs,
        last_14_days,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::migrations;

    fn test_db() -> Connection {
        let mut conn = Connection::open_in_memory().expect("in-memory database must open");
        migrations::run(&mut conn).expect("migrations must run");
        conn.execute(
            "INSERT INTO games (id, title, launch_type, exe_path, added_at, updated_at)
             VALUES ('g1', 'Test', 'exe', 'C:\\Test\\test.exe', 1000, 1000)",
            [],
        )
        .expect("game must insert");
        conn
    }

    #[test]
    fn short_sessions_are_discarded_and_long_ones_accumulate() {
        let conn = test_db();
        conn.execute(
            "INSERT INTO play_sessions (id, game_id, started_at, last_heartbeat_at)
             VALUES (1, 'g1', 1000, 1000), (2, 'g1', 2000, 2000)",
            [],
        )
        .expect("sessions must insert");

        assert!(!finish(&conn, 1, "g1", 1005, 5).expect("finish works"));
        assert!(finish(&conn, 2, "g1", 2060, 60).expect("finish works"));

        let (total, last): (i64, Option<i64>) = conn
            .query_row(
                "SELECT total_playtime_secs, last_played_at FROM games WHERE id = 'g1'",
                [],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .expect("game must exist");
        assert_eq!(total, 60);
        assert_eq!(last, Some(2060));

        let remaining: i64 = conn
            .query_row("SELECT COUNT(*) FROM play_sessions", [], |row| row.get(0))
            .expect("count works");
        assert_eq!(remaining, 1);
    }

    #[test]
    fn stats_include_session_count_and_today_bucket() {
        let conn = test_db();
        let now = Local::now().timestamp();
        conn.execute(
            "INSERT INTO play_sessions (game_id, started_at, ended_at, last_heartbeat_at, duration_secs)
             VALUES ('g1', ?1, ?1, ?1, 120)",
            [now],
        )
        .expect("session must insert");
        conn.execute(
            "UPDATE games SET total_playtime_secs = 120 WHERE id = 'g1'",
            [],
        )
        .expect("total must update");

        let stats = stats(&conn, "g1").expect("stats work");
        assert_eq!(stats.total_secs, 120);
        assert_eq!(stats.session_count, 1);
        assert_eq!(stats.week_secs, 120);
        assert_eq!(stats.last_14_days.len(), 14);
        assert_eq!(stats.last_14_days.last().map(|day| day.secs), Some(120));
    }
}
