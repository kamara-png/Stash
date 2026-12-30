//! Versioned migrations. Each entry is applied once, in a transaction, and the
//! version is recorded in `schema_migrations`.

use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{Connection, OptionalExtension};

use crate::error::{AppError, AppResult};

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

// v6: Fortnite entries added before the track remap existed (Epic launcher
// name) or via Xbox (gamelaunchhelper.exe stub under C:\XboxGames\Fortnite)
// track a helper that exits seconds after boot, so playtime never records —
// not even for a Fortnite already open (the outside tracker watches for the
// helper name, which is gone). Point them at the real shipping process.
// gamelaunchhelper.exe is a generic Xbox stub, so only Fortnite-looking rows
// (title or exe path) are remapped.
const MIGRATION_6: &str = r#"
UPDATE games SET track_process = 'FortniteClient-Win64-Shipping.exe'
WHERE lower(coalesce(track_process, '')) = 'fortnitelauncher.exe'
   OR (
       lower(coalesce(track_process, '')) = 'gamelaunchhelper.exe'
       AND (
           lower(title) LIKE '%fortnite%'
           OR lower(coalesce(exe_path, '')) LIKE '%fortnite%'
       )
   );
"#;


// v7: emulation support. Adds launch_type 'rom' plus rom_path, system and
// emulator_path columns. SQLite cannot widen a CHECK constraint in place, so
// the games table is rebuilt (SQLite 12-step procedure): foreign keys are
// disabled OUTSIDE the transaction, rows are copied with an explicit column
// list (new columns NULL), the old table is dropped, the new one renamed,
// the games index recreated, then foreign_key_check runs before FKs are
// re-enabled and the version row is recorded. Handled specially in run().
const MIGRATION_7: &str = r#"
BEGIN TRANSACTION;
CREATE TABLE games_new (
    id                  TEXT PRIMARY KEY,
    title               TEXT NOT NULL,
    sort_title          TEXT,
    launch_type         TEXT NOT NULL CHECK (launch_type IN ('exe', 'url', 'rom')),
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
    updated_at          INTEGER NOT NULL,
    description         TEXT,
    developer           TEXT,
    release_year        INTEGER,
    user_rating         INTEGER NOT NULL DEFAULT 0,
    status              TEXT NOT NULL DEFAULT 'owned',
    notes               TEXT,
    tags                TEXT NOT NULL DEFAULT '',
    save_path           TEXT,
    launch_presets      TEXT,
    input_enabled       INTEGER NOT NULL DEFAULT 0,
    input_profile       TEXT,
    anticheat_detected  INTEGER NOT NULL DEFAULT 0,
    anticheat_detail    TEXT,
    anticheat_checked_at INTEGER,
    rom_path            TEXT,
    system              TEXT,
    emulator_path       TEXT
);

INSERT INTO games_new (
    id, title, sort_title, launch_type, exe_path, launch_url, working_dir,
    launch_args, track_process, run_as_admin, steam_app_id, sgdb_game_id,
    news_source, favorite, hidden, added_at, last_played_at,
    total_playtime_secs, metadata_status, updated_at,
    description, developer, release_year, user_rating, status, notes,
    tags, save_path, launch_presets, input_enabled, input_profile,
    anticheat_detected, anticheat_detail, anticheat_checked_at,
    rom_path, system, emulator_path
) SELECT
    id, title, sort_title, launch_type, exe_path, launch_url, working_dir,
    launch_args, track_process, run_as_admin, steam_app_id, sgdb_game_id,
    news_source, favorite, hidden, added_at, last_played_at,
    total_playtime_secs, metadata_status, updated_at,
    description, developer, release_year, user_rating, status, notes,
    tags, save_path, launch_presets, input_enabled, input_profile,
    anticheat_detected, anticheat_detail, anticheat_checked_at,
    NULL, NULL, NULL
FROM games;

DROP TABLE games;
ALTER TABLE games_new RENAME TO games;
CREATE INDEX idx_games_last_played ON games(last_played_at);
COMMIT;
"#;

const MIGRATIONS: &[&str] = &[
    MIGRATION_1,
    MIGRATION_2,
    MIGRATION_3,
    MIGRATION_4,
    MIGRATION_5,
    MIGRATION_6,
    MIGRATION_7,
];

fn now_secs() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64
}

/// Migration 7 rebuilds the games table, so it cannot run inside the usual
/// transaction wrapper: PRAGMA foreign_keys must be toggled outside any
/// transaction. The SQL carries its own BEGIN TRANSACTION...COMMIT; the
/// version row is recorded only after foreign_key_check passes and FKs are
/// back on.
fn run_migration_7(conn: &mut Connection) -> AppResult<()> {
    conn.execute_batch("PRAGMA foreign_keys=OFF;")?;
    let rebuild = conn.execute_batch(MIGRATION_7);
    if let Err(error) = rebuild {
        let _ = conn.execute_batch("ROLLBACK;");
        let _ = conn.execute_batch("PRAGMA foreign_keys=ON;");
        return Err(error.into());
    }
    // Any violation here means the rebuild lost referential integrity: fail
    // loudly rather than recording a migration that orphaned child rows.
    let violation: Option<i64> = conn
        .query_row("SELECT 1 FROM pragma_foreign_key_check LIMIT 1", [], |row| {
            row.get(0)
        })
        .optional()?;
    conn.execute_batch("PRAGMA foreign_keys=ON;")?;
    if violation.is_some() {
        return Err(AppError::internal(
            "Migration 7 failed its foreign key check; games table rebuild aborted",
        ));
    }
    conn.execute(
        "INSERT INTO schema_migrations (version, applied_at) VALUES (7, ?1)",
        [now_secs()],
    )?;
    Ok(())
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
        if version == 7 {
            run_migration_7(conn)?;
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

    #[test]
    fn migration_6_retargets_fortnite_helpers_only() {
        let mut conn = Connection::open_in_memory().expect("in-memory database must open");
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS schema_migrations (
                version INTEGER PRIMARY KEY,
                applied_at INTEGER NOT NULL
            );",
        )
        .expect("schema_migrations");
        for (index, sql) in MIGRATIONS[..5].iter().enumerate() {
            conn.execute_batch(sql).expect("migration must run");
            conn.execute(
                "INSERT INTO schema_migrations (version, applied_at) VALUES (?1, 0)",
                [index as i64 + 1],
            )
            .expect("version recorded");
        }
        let insert = |id: &str, title: &str, exe: &str, track: &str| {
            conn.execute(
                "INSERT INTO games (id, title, launch_type, exe_path, track_process, added_at, updated_at)
                 VALUES (?1, ?2, 'exe', ?3, ?4, 0, 0)",
                rusqlite::params![id, title, exe, track],
            )
            .expect("game must insert");
        };
        insert(
            "fn",
            "Fortnite",
            r"C:\XboxGames\Fortnite\Content\gamelaunchhelper.exe",
            "gamelaunchhelper.exe",
        );
        insert(
            "epic",
            "Fortnite",
            r"C:\Games\Fortnite\FortniteLauncher.exe",
            "FortniteLauncher.exe",
        );
        insert(
            "other",
            "Some Xbox Game",
            r"C:\XboxGames\Other\Content\gamelaunchhelper.exe",
            "gamelaunchhelper.exe",
        );

        run(&mut conn).expect("migration 6 must run");

        let track_of = |id: &str| -> String {
            conn.query_row("SELECT track_process FROM games WHERE id = ?1", [id], |row| {
                row.get(0)
            })
            .expect("game must exist")
        };
        assert_eq!(track_of("fn"), "FortniteClient-Win64-Shipping.exe");
        assert_eq!(track_of("epic"), "FortniteClient-Win64-Shipping.exe");
        assert_eq!(track_of("other"), "gamelaunchhelper.exe");
    }

    #[test]
    fn migration_7_preserves_games_and_child_rows_and_allows_rom() {
        let mut conn = Connection::open_in_memory().expect("in-memory database must open");
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS schema_migrations (
                version INTEGER PRIMARY KEY,
                applied_at INTEGER NOT NULL
            );",
        )
        .expect("schema_migrations");
        for (index, sql) in MIGRATIONS[..6].iter().enumerate() {
            conn.execute_batch(sql).expect("migration must run");
            conn.execute(
                "INSERT INTO schema_migrations (version, applied_at) VALUES (?1, 0)",
                [index as i64 + 1],
            )
            .expect("version recorded");
        }
        conn.execute(
            "INSERT INTO games (id, title, launch_type, exe_path, working_dir, tags, status, added_at, updated_at)
             VALUES ('g1', 'Hades', 'exe', ?1, ?2, 'roguelike', 'playing', 0, 0)",
            rusqlite::params![r"C:\Games\Hades.exe", r"C:\Games"],
        )
        .expect("game must insert");
        conn.execute(
            "INSERT INTO artwork (game_id, kind, source, local_path, updated_at)
             VALUES ('g1', 'grid', 'sgdb', 'art.jpg', 0)",
            [],
        )
        .expect("artwork must insert");
        conn.execute(
            "INSERT INTO play_sessions (game_id, started_at, last_heartbeat_at)
             VALUES ('g1', 10, 10)",
            [],
        )
        .expect("session must insert");

        run(&mut conn).expect("migration 7 must run");

        let version: i64 = conn
            .query_row("SELECT MAX(version) FROM schema_migrations", [], |row| row.get(0))
            .expect("version readable");
        assert_eq!(version, 7);

        let row: (String, Option<String>, Option<String>, String, String) = conn
            .query_row(
                "SELECT title, exe_path, rom_path, tags, status FROM games WHERE id = 'g1'",
                [],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
            )
            .expect("game must survive migration 7");
        assert_eq!(row.0, "Hades");
        assert_eq!(row.1.as_deref(), Some(r"C:\Games\Hades.exe"));
        assert_eq!(row.2, None);
        assert_eq!(row.3, "roguelike");
        assert_eq!(row.4, "playing");

        let artwork: i64 = conn
            .query_row("SELECT COUNT(*) FROM artwork WHERE game_id = 'g1'", [], |r| r.get(0))
            .expect("artwork count readable");
        assert_eq!(artwork, 1, "child artwork rows must survive the rebuild");
        let sessions: i64 = conn
            .query_row("SELECT COUNT(*) FROM play_sessions WHERE game_id = 'g1'", [], |r| r.get(0))
            .expect("session count readable");
        assert_eq!(sessions, 1, "child play_sessions rows must survive the rebuild");

        conn.execute(
            "INSERT INTO games (id, title, launch_type, rom_path, system, emulator_path, added_at, updated_at)
             VALUES ('g2', 'Chrono Trigger', 'rom', ?1, 'SNES', ?2, 0, 0)",
            rusqlite::params![r"C:\Roms\ct.sfc", r"C:\Emulators\snes9x.exe"],
        )
        .expect("launch_type 'rom' must be accepted after migration 7");
    }
}
