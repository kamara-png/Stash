//! Versioned migrations. Each entry is applied once, in a transaction, and the
//! version is recorded in `schema_migrations`.

use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::Connection;

use crate::error::AppResult;

const MIGRATION_1: &str = r#"
CREATE TABLE games (
    id                  TEXT PRIMARY KEY,
    title               TEXT NOT NULL,
    sort_title          TEXT,
    launch_type         TEXT NOT NULL CHECK (launch_type IN ('exe', 'url')),
    exe_path            TEXT,
    launch_url          TEXT,
    working_dir         TEXT,
    launch_args         TEXT,
    track_process       TEXT,
    run_as_admin        INTEGER NOT NULL DEFAULT 0,
    steam_app_id        INTEGER,
    sgdb_game_id        INTEGER,
    news_source         TEXT NOT NULL DEFAULT 'steam',
    favorite            INTEGER NOT NULL DEFAULT 0,
    hidden              INTEGER NOT NULL DEFAULT 0,
    added_at            INTEGER NOT NULL,
    last_played_at      INTEGER,
    total_playtime_secs INTEGER NOT NULL DEFAULT 0,
    metadata_status     TEXT NOT NULL DEFAULT 'pending',
    updated_at          INTEGER NOT NULL
);

CREATE TABLE artwork (
    game_id     TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    kind        TEXT NOT NULL CHECK (kind IN ('grid', 'wide', 'hero', 'logo', 'icon')),
    source      TEXT NOT NULL,
    remote_id   INTEGER,
    remote_url  TEXT,
    local_path  TEXT NOT NULL,
    thumb_path  TEXT,
    width       INTEGER,
    height      INTEGER,
    updated_at  INTEGER NOT NULL,
    PRIMARY KEY (game_id, kind)
);

CREATE TABLE play_sessions (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    game_id           TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    started_at        INTEGER NOT NULL,
    ended_at          INTEGER,
    last_heartbeat_at INTEGER NOT NULL,
    duration_secs     INTEGER,
    launched_by       TEXT NOT NULL DEFAULT 'stash'
);

CREATE TABLE news_items (
    id           TEXT PRIMARY KEY,
    game_id      TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    title        TEXT NOT NULL,
    url          TEXT NOT NULL,
    author       TEXT,
    source_label TEXT,
    is_official  INTEGER NOT NULL DEFAULT 0,
    summary      TEXT,
    image_url    TEXT,
    published_at INTEGER NOT NULL,
    fetched_at   INTEGER NOT NULL,
    read         INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE news_fetch_log (
    game_id         TEXT PRIMARY KEY REFERENCES games(id) ON DELETE CASCADE,
    last_fetched_at INTEGER NOT NULL,
    last_status     TEXT NOT NULL
);

CREATE TABLE settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE INDEX idx_play_sessions_game ON play_sessions(game_id);
CREATE INDEX idx_news_items_game_published ON news_items(game_id, published_at DESC);
CREATE INDEX idx_games_last_played ON games(last_played_at);
"#;

// v2: add the horizontal-cover artwork kind ('wide', 920x430) alongside the
// original four. SQLite cannot widen a CHECK constraint in place, so the
// artwork table is rebuilt with its rows carried over.
const MIGRATION_2: &str = r#"
CREATE TABLE artwork_new (
    game_id     TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    kind        TEXT NOT NULL CHECK (kind IN ('grid', 'wide', 'hero', 'logo', 'icon')),
    source      TEXT NOT NULL,
    remote_id   INTEGER,
    remote_url  TEXT,
    local_path  TEXT NOT NULL,
    thumb_path  TEXT,
    width       INTEGER,
    height      INTEGER,
    updated_at  INTEGER NOT NULL,
    PRIMARY KEY (game_id, kind)
);

INSERT INTO artwork_new SELECT * FROM artwork;

DROP TABLE artwork;
ALTER TABLE artwork_new RENAME TO artwork;
"#;

// v3 (0.3.0): library organisation + per-game extras. New nullable columns on
// games (description/developer/release year, user rating 0-5, completion
// status, free-form notes, comma-joined tags, save folder, launch presets as
// JSON text) plus collections tables.
const MIGRATION_3: &str = r#"
ALTER TABLE games ADD COLUMN description TEXT;
ALTER TABLE games ADD COLUMN developer TEXT;
ALTER TABLE games ADD COLUMN release_year INTEGER;
ALTER TABLE games ADD COLUMN user_rating INTEGER NOT NULL DEFAULT 0;
ALTER TABLE games ADD COLUMN status TEXT NOT NULL DEFAULT 'owned';
ALTER TABLE games ADD COLUMN notes TEXT;
ALTER TABLE games ADD COLUMN tags TEXT NOT NULL DEFAULT '';
ALTER TABLE games ADD COLUMN save_path TEXT;
ALTER TABLE games ADD COLUMN launch_presets TEXT;

CREATE TABLE collections (
    id         TEXT PRIMARY KEY,
    name       TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

CREATE TABLE game_collections (
    game_id       TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    collection_id TEXT NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
    PRIMARY KEY (game_id, collection_id)
);
CREATE INDEX idx_game_collections_collection ON game_collections(collection_id);
"#;

// v4 (0.4.0): Stash Input per-game settings. Off by default; the profile is
// JSON text (the launch_presets precedent) holding binding names only.
const MIGRATION_4: &str = r#"
ALTER TABLE games ADD COLUMN input_enabled INTEGER NOT NULL DEFAULT 0;
ALTER TABLE games ADD COLUMN input_profile TEXT;
"#;

// v5 (0.4.1): anti-cheat detection cache. Detected games still allow Stash
// Input, but only after the user confirms the ban-risk warning at launch
// (and is reminded when enabling it in Properties).
const MIGRATION_5: &str = r#"
ALTER TABLE games ADD COLUMN anticheat_detected INTEGER NOT NULL DEFAULT 0;
ALTER TABLE games ADD COLUMN anticheat_detail TEXT;
ALTER TABLE games ADD COLUMN anticheat_checked_at INTEGER;
"#;

const MIGRATIONS: &[&str] = &[
    MIGRATION_1,
    MIGRATION_2,
    MIGRATION_3,
    MIGRATION_4,
    MIGRATION_5,
];

fn now_secs() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64
}

pub fn run(conn: &mut Connection) -> AppResult<()> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS schema_migrations (
            version INTEGER PRIMARY KEY,
            applied_at INTEGER NOT NULL
        );",
    )?;

    let current: i64 = conn.query_row(
        "SELECT COALESCE(MAX(version), 0) FROM schema_migrations",
        [],
        |row| row.get(0),
    )?;

    for (index, sql) in MIGRATIONS.iter().enumerate() {
        let version = (index + 1) as i64;
        if version <= current {
            continue;
        }
        let tx = conn.transaction()?;
        tx.execute_batch(sql)?;
        tx.execute(
            "INSERT INTO schema_migrations (version, applied_at) VALUES (?1, ?2)",
            rusqlite::params![version, now_secs()],
        )?;
        tx.commit()?;
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migrations_are_idempotent() {
        let mut conn = Connection::open_in_memory().expect("in-memory database must open");
        run(&mut conn).expect("first migration run must succeed");
        run(&mut conn).expect("second migration run must be a no-op");

        let version: i64 = conn
            .query_row(
                "SELECT COALESCE(MAX(version), 0) FROM schema_migrations",
                [],
                |row| row.get(0),
            )
            .expect("migration version must be readable");
        assert_eq!(version, MIGRATIONS.len() as i64);

        let tables: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
                [],
                |row| row.get(0),
            )
            .expect("table count must be readable");
        // games, artwork, play_sessions, news_items, news_fetch_log, settings,
        // collections, game_collections plus schema_migrations.
        assert_eq!(tables, 9);
    }
}
