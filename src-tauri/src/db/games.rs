use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{Connection, OptionalExtension};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::models::{clean_tags, Game, GameInput, GamePatch};

pub const STATUSES: &[&str] = &["owned", "backlog", "playing", "completed", "abandoned"];

pub fn valid_status(status: &str) -> AppResult<String> {
    let lowered = status.trim().to_lowercase();
    if STATUSES.contains(&lowered.as_str()) {
        Ok(lowered)
    } else {
        Err(AppError::invalid("Unknown status"))
    }
}

fn empty_to_none(value: Option<String>) -> Option<String> {
    value.filter(|s| !s.trim().is_empty())
}

/// Fortnite boots through a short-lived helper that exits while the real game
/// (FortniteClient-Win64-Shipping.exe) keeps running: FortniteLauncher.exe on
/// Epic, or gamelaunchhelper.exe on Xbox (C:\XboxGames\Fortnite\...). Tracking
/// the helper ends (or never starts) playtime seconds after boot — including
/// for a Fortnite that is already open, which the outside tracker looks for by
/// this name. gamelaunchhelper.exe is a generic Xbox stub, so it is only
/// remapped when the game is recognisably Fortnite (title or path).
fn effective_track_process(title: &str, exe_path: Option<&str>, track: String) -> String {
    let base = track
        .rsplit(['\\', '/'])
        .next()
        .unwrap_or(&track)
        .to_lowercase();
    let is_fortnite = title.to_lowercase().contains("fortnite")
        || exe_path.is_some_and(|path| path.to_lowercase().contains("fortnite"));
    if base == "fortnitelauncher.exe" || (base == "gamelaunchhelper.exe" && is_fortnite) {
        "FortniteClient-Win64-Shipping.exe".to_string()
    } else {
        track
    }
}
use crate::services::title::clean_title;

pub fn now_secs() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64
}

pub fn list(conn: &Connection) -> AppResult<Vec<Game>> {
    let sql = format!(
        "SELECT {} FROM games ORDER BY COALESCE(sort_title, title) COLLATE NOCASE ASC",
        Game::COLUMNS
    );
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map([], Game::from_row)?;
    let mut games = Vec::new();
    for row in rows {
        games.push(row?);
    }
    Ok(games)
}

pub fn get(conn: &Connection, id: &str) -> AppResult<Game> {
    let sql = format!("SELECT {} FROM games WHERE id = ?1", Game::COLUMNS);
    conn.query_row(&sql, [id], Game::from_row)
        .map_err(|_| AppError::not_found("Game not found"))
}

/// Recheck a target before saving so the same executable cannot be added twice.
pub fn target_exists(conn: &Connection, input: &GameInput) -> AppResult<bool> {
    // ROM games share one emulator exe, so the ROM path is the identity here
    // (not exe_path, which is always null for rom games).
    if input.launch_type == "rom" {
        if let Some(path) = input.rom_path.as_deref().filter(|s| !s.trim().is_empty()) {
            let found: Option<i64> = conn
                .query_row(
                    "SELECT 1 FROM games WHERE lower(rom_path) = lower(?1) LIMIT 1",
                    [path],
                    |row| row.get(0),
                )
                .optional()?;
            return Ok(found.is_some());
        }
        return Ok(false);
    }
    if let Some(path) = input.exe_path.as_deref() {
        let found: Option<i64> = conn
            .query_row(
                "SELECT 1 FROM games WHERE lower(exe_path) = lower(?1) LIMIT 1",
                [path],
                |row| row.get(0),
            )
            .optional()?;
        return Ok(found.is_some());
    }
    if let Some(url) = input.launch_url.as_deref() {
        let found: Option<i64> = conn
            .query_row(
                "SELECT 1 FROM games WHERE lower(launch_url) = lower(?1) LIMIT 1",
                [url],
                |row| row.get(0),
            )
            .optional()?;
        return Ok(found.is_some());
    }
    Ok(false)
}

pub fn insert(conn: &mut Connection, input: &GameInput) -> AppResult<Game> {
    if input.title.trim().is_empty() {
        return Err(AppError::invalid("A title is required"));
    }
    if input.launch_type != "exe" && input.launch_type != "url" && input.launch_type != "rom" {
        return Err(AppError::invalid("Unsupported launch type"));
    }
    if input.launch_type == "exe" && input.exe_path.as_deref().is_none_or(str::is_empty) {
        return Err(AppError::invalid("An executable path is required"));
    }
    if input.launch_type == "url" && input.launch_url.as_deref().is_none_or(str::is_empty) {
        return Err(AppError::invalid("A launch URL is required"));
    }
    if input.launch_type == "rom" {
        if input.rom_path.as_deref().is_none_or(|s| s.trim().is_empty()) {
            return Err(AppError::invalid("A ROM path is required"));
        }
        if input.emulator_path.as_deref().is_none_or(|s| s.trim().is_empty()) {
            return Err(AppError::invalid("An emulator path is required"));
        }
    }
    if target_exists(conn, input)? {
        return Err(AppError::conflict(
            "This game is already in your library",
        ));
    }

    let now = now_secs();
    let id = Uuid::new_v4().to_string();
    let sort_title = clean_title(&input.title).to_lowercase();
    let launch_type = input.launch_type.clone();
    let is_rom = launch_type == "rom";
    // ROM games launch through the emulator: any exe_path sent is ignored.
    let exe_path = if is_rom { None } else { input.exe_path.clone() };
    let launch_url = input.launch_url.clone();
    let rom_path = empty_to_none(input.rom_path.clone());
    let system = empty_to_none(input.system.clone());
    let emulator_path = empty_to_none(input.emulator_path.clone());
    // Working dir and tracked process default from the file that actually
    // runs: the emulator for ROM games, the exe otherwise.
    let fallback_path = if is_rom {
        emulator_path.as_deref()
    } else {
        exe_path.as_deref()
    };
    let working_dir = input.working_dir.clone().or_else(|| {
        fallback_path
            .and_then(|path| std::path::Path::new(path).parent())
            .map(|parent| parent.to_string_lossy().into_owned())
    });
    let track_process = input.track_process.clone().or_else(|| {
        fallback_path
            .and_then(|path| std::path::Path::new(path).file_name())
            .map(|name| name.to_string_lossy().into_owned())
    });
    let track_process = track_process.map(|track| {
        effective_track_process(&input.title, exe_path.as_deref(), track)
    });
    let news_source = input.news_source.clone().unwrap_or_else(|| "steam".to_string());

    let status = valid_status(&input.status)?;
    let rating = input.user_rating.clamp(0, 5);
    let tags_joined = clean_tags(&input.tags).join(",");
    conn.execute(
        "INSERT INTO games (
            id, title, sort_title, launch_type, exe_path, launch_url, working_dir,
            launch_args, track_process, run_as_admin, steam_app_id, sgdb_game_id,
            news_source, favorite, hidden, added_at, last_played_at,
            total_playtime_secs, metadata_status, updated_at,
            description, developer, release_year, user_rating, status, notes,
            tags, save_path, launch_presets, input_enabled, input_profile,
            anticheat_detected, anticheat_detail, anticheat_checked_at,
            rom_path, system, emulator_path
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, 0, 0,
                 ?14, NULL, 0, 'pending', ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?23, ?24, ?25, ?26, ?27, ?28, ?29, ?30, ?31, ?32)",
        rusqlite::params![
            id,
            input.title.trim(),
            sort_title,
            launch_type,
            exe_path,
            launch_url,
            working_dir,
            input.launch_args,
            track_process,
            i64::from(input.run_as_admin),
            input.steam_app_id,
            input.sgdb_game_id,
            news_source,
            now,
            now,
            empty_to_none(input.description.clone()),
            empty_to_none(input.developer.clone()),
            input.release_year,
            rating,
            status,
            empty_to_none(input.notes.clone()),
            tags_joined,
            empty_to_none(input.save_path.clone()),
            empty_to_none(input.launch_presets.clone()),
            i64::from(input.input_enabled.unwrap_or(false)),
            empty_to_none(input.input_profile.clone()),
            i64::from(input.anticheat_detected.unwrap_or(false)),
            crate::services::anticheat::local_detail_for_game(input),
            None::<i64>,
            rom_path,
            system,
            emulator_path,
        ],
    )?;

    get(conn, &id)
}

pub fn update(conn: &mut Connection, id: &str, patch: &GamePatch) -> AppResult<Game> {
    let existing = get(conn, id)?;
    let title = patch.title.as_deref().unwrap_or(&existing.title);
    if title.trim().is_empty() {
        return Err(AppError::invalid("A title is required"));
    }

    let launch_type = existing.launch_type.clone();
    let is_rom = launch_type == "rom";
    // ROM games never carry an exe_path: launches go through the emulator.
    let exe_path = if is_rom {
        None
    } else {
        patch.exe_path.clone().or(existing.exe_path)
    };
    let launch_url = patch.launch_url.clone().or(existing.launch_url);
    if launch_type == "exe" && exe_path.as_deref().is_none_or(str::is_empty) {
        return Err(AppError::invalid("An executable path is required"));
    }
    if launch_type == "url" && launch_url.as_deref().is_none_or(str::is_empty) {
        return Err(AppError::invalid("A launch URL is required"));
    }
    // Rom fields: Some("") clears the stored value, None keeps it; a rom game
    // must still have both paths after the patch is applied.
    let rom_path = match &patch.rom_path {
        Some(v) => empty_to_none(Some(v.clone())),
        None => existing.rom_path.clone(),
    };
    let system = match &patch.system {
        Some(v) => empty_to_none(Some(v.clone())),
        None => existing.system.clone(),
    };
    let emulator_path = match &patch.emulator_path {
        Some(v) => empty_to_none(Some(v.clone())),
        None => existing.emulator_path.clone(),
    };
    if is_rom {
        if rom_path.as_deref().is_none_or(|s| s.trim().is_empty()) {
            return Err(AppError::invalid("A ROM path is required"));
        }
        if emulator_path.as_deref().is_none_or(|s| s.trim().is_empty()) {
            return Err(AppError::invalid("An emulator path is required"));
        }
    }

    // New 0.3.0 fields: Some("") clears the stored value, None keeps it.
    let status = match &patch.status {
        Some(s) => valid_status(s)?,
        None => existing.status.clone(),
    };
    let rating = patch.user_rating.unwrap_or(existing.user_rating).clamp(0, 5);
    let tags_joined = match &patch.tags {
        Some(tags) => clean_tags(tags).join(","),
        None => existing.tags.join(","),
    };
    // Same Fortnite helper remap as insert: a game added before the remap
    // existed (or via Xbox gamelaunchhelper.exe) must not keep tracking the
    // short-lived boot helper just because Properties saved it back.
    let track_process = patch
        .track_process
        .clone()
        .or(existing.track_process)
        .map(|track| effective_track_process(title, exe_path.as_deref(), track));
    conn.execute(
        "UPDATE games SET
            title = ?2, sort_title = ?3, exe_path = ?4, launch_url = ?5,
            working_dir = ?6, launch_args = ?7, track_process = ?8,
            run_as_admin = ?9, steam_app_id = ?10, sgdb_game_id = ?11,
            news_source = ?12, updated_at = ?13,
            description = ?14, developer = ?15, release_year = ?16,
            user_rating = ?17, status = ?18, notes = ?19, tags = ?20,
            save_path = ?21, launch_presets = ?22, input_enabled = ?23, input_profile = ?24, anticheat_detected = ?25,
            rom_path = ?26, system = ?27, emulator_path = ?28
         WHERE id = ?1",
        rusqlite::params![
            id,
            title.trim(),
            clean_title(title).to_lowercase(),
            exe_path,
            launch_url,
            patch.working_dir.clone().or(existing.working_dir),
            patch.launch_args.clone().or(existing.launch_args),
            track_process,
            patch
                .run_as_admin
                .map(i64::from)
                .unwrap_or(i64::from(existing.run_as_admin)),
            patch.steam_app_id.or(existing.steam_app_id),
            patch.sgdb_game_id.or(existing.sgdb_game_id),
            patch.news_source.clone().or(Some(existing.news_source)),
            now_secs(),
            match &patch.description { Some(v) => empty_to_none(Some(v.clone())), None => existing.description.clone() },
            match &patch.developer { Some(v) => empty_to_none(Some(v.clone())), None => existing.developer.clone() },
            patch
                .release_year
                .filter(|year| *year > 0)
                .or(existing.release_year),
            rating,
            status,
            match &patch.notes { Some(v) => empty_to_none(Some(v.clone())), None => existing.notes.clone() },
            tags_joined,
            match &patch.save_path { Some(v) => empty_to_none(Some(v.clone())), None => existing.save_path.clone() },
            match &patch.launch_presets { Some(v) => empty_to_none(Some(v.clone())), None => existing.launch_presets.clone() },
            patch.input_enabled.map(i64::from).unwrap_or(i64::from(existing.input_enabled)),
            match &patch.input_profile { Some(v) => empty_to_none(Some(v.clone())), None => existing.input_profile.clone() },
            // Anti-cheat is never user-set directly: detection owns it, and a
            // detected game can only enable Stash Input after confirming the
            // warning (Properties UI + launch gate enforce that).
            i64::from(existing.anticheat_detected),
            rom_path,
            system,
            emulator_path,
        ],
    )?;

    get(conn, id)
}

pub fn remove(conn: &Connection, id: &str) -> AppResult<()> {
    let changed = conn.execute("DELETE FROM games WHERE id = ?1", [id])?;
    if changed == 0 {
        return Err(AppError::not_found("Game not found"));
    }
    Ok(())
}

pub fn set_bool(conn: &Connection, id: &str, field: &str, value: bool) -> AppResult<()> {
    let column = match field {
        "favorite" => "favorite",
        "hidden" => "hidden",
        _ => return Err(AppError::invalid("Unknown game flag")),
    };
    let sql = format!("UPDATE games SET {column} = ?2, updated_at = ?3 WHERE id = ?1");
    let changed = conn.execute(&sql, rusqlite::params![id, i64::from(value), now_secs()])?;
    if changed == 0 {
        return Err(AppError::not_found("Game not found"));
    }
    Ok(())
}

pub fn create_session(
    conn: &Connection,
    game_id: &str,
    started_at: i64,
    launched_by: &str,
) -> AppResult<i64> {
    conn.execute(
        "INSERT INTO play_sessions (game_id, started_at, last_heartbeat_at, launched_by)
         VALUES (?1, ?2, ?2, ?3)",
        rusqlite::params![game_id, started_at, launched_by],
    )?;
    Ok(conn.last_insert_rowid())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::migrations;

    fn test_db() -> Connection {
        let mut conn = Connection::open_in_memory().expect("in-memory database must open");
        migrations::run(&mut conn).expect("migrations must run");
        conn
    }

    fn sample_input() -> GameInput {
        GameInput {
            title: "Hades".into(),
            launch_type: "exe".into(),
            exe_path: Some(r"C:\Games\Hades\Hades.exe".into()),
            launch_url: None,
            working_dir: None,
            launch_args: None,
            track_process: None,
            run_as_admin: false,
            steam_app_id: None,
            sgdb_game_id: None,
            news_source: None,
            description: None,
            developer: None,
            release_year: None,
            user_rating: 0,
            status: "owned".into(),
            notes: None,
            tags: vec![],
            save_path: None,
            launch_presets: None,
            input_enabled: None,
            input_profile: None,
            anticheat_detected: None,
            rom_path: None,
            system: None,
            emulator_path: None,
        }
    }

    #[test]
    fn adding_a_game_fills_defaults_and_blocks_duplicates() {
        let mut conn = test_db();
        let game = insert(&mut conn, &sample_input()).expect("game must be added");
        assert_eq!(game.sort_title.as_deref(), Some("hades"));
        assert_eq!(game.track_process.as_deref(), Some("Hades.exe"));
        assert_eq!(game.working_dir.as_deref(), Some(r"C:\Games\Hades"));
        assert_eq!(game.metadata_status, "pending");

        let error = insert(&mut conn, &sample_input()).expect_err("duplicate must fail");
        assert_eq!(error.code(), "CONFLICT");
    }

    #[test]
    fn xbox_fortnite_tracks_the_shipping_process_not_the_helper() {
        let mut conn = test_db();
        let mut input = sample_input();
        input.title = "Fortnite".into();
        input.exe_path = Some(r"C:\XboxGames\Fortnite\Content\gamelaunchhelper.exe".into());
        let game = insert(&mut conn, &input).expect("game must be added");
        assert_eq!(
            game.track_process.as_deref(),
            Some("FortniteClient-Win64-Shipping.exe")
        );

        // gamelaunchhelper.exe is a generic Xbox stub: other games keep it.
        let mut other = sample_input();
        other.title = "Some Xbox Game".into();
        other.exe_path = Some(r"C:\XboxGames\Other\Content\gamelaunchhelper.exe".into());
        let game = insert(&mut conn, &other).expect("game must be added");
        assert_eq!(game.track_process.as_deref(), Some("gamelaunchhelper.exe"));
    }

    #[test]
    fn updates_and_removes_games() {
        let mut conn = test_db();
        let game = insert(&mut conn, &sample_input()).expect("game must be added");
        let patch = GamePatch {
            title: Some("Hades II".into()),
            ..Default::default()
        };
        let updated = update(&mut conn, &game.id, &patch).expect("update must succeed");
        assert_eq!(updated.title, "Hades II");
        assert_eq!(updated.sort_title.as_deref(), Some("hades ii"));

        remove(&conn, &game.id).expect("remove must succeed");
        assert!(list(&conn).expect("list must work").is_empty());
    }

    fn rom_input() -> GameInput {
        let mut input = sample_input();
        input.title = "Chrono Trigger".into();
        input.launch_type = "rom".into();
        input.exe_path = Some(r"C:\Emulators\ignored.exe".into());
        input.rom_path = Some(r"C:\Roms\snes\ct.sfc".into());
        input.system = Some("SNES".into());
        input.emulator_path = Some(r"C:\Emulators\snes9x.exe".into());
        input
    }

    #[test]
    fn rom_game_defaults_from_emulator_and_ignores_exe_path() {
        let mut conn = test_db();
        let game = insert(&mut conn, &rom_input()).expect("rom game must be added");
        assert_eq!(game.launch_type, "rom");
        assert_eq!(game.exe_path, None, "exe_path must be stored as null for rom games");
        assert_eq!(game.rom_path.as_deref(), Some(r"C:\Roms\snes\ct.sfc"));
        assert_eq!(game.system.as_deref(), Some("SNES"));
        assert_eq!(game.track_process.as_deref(), Some("snes9x.exe"));
        assert_eq!(game.working_dir.as_deref(), Some(r"C:\Emulators"));
    }

    #[test]
    fn rom_duplicates_are_by_rom_path_not_emulator() {
        let mut conn = test_db();
        insert(&mut conn, &rom_input()).expect("first rom game must be added");

        // Same ROM through a different emulator is still the same game.
        let mut dup = rom_input();
        dup.emulator_path = Some(r"C:\Emulators\zsnes.exe".into());
        let error = insert(&mut conn, &dup).expect_err("duplicate rom path must fail");
        assert_eq!(error.code(), "CONFLICT");

        // Same emulator, different ROM is a different game.
        let mut other = rom_input();
        other.title = "Super Metroid".into();
        other.rom_path = Some(r"C:\Roms\snes\sm.sfc".into());
        insert(&mut conn, &other).expect("different rom on same emulator must be added");
        assert_eq!(list(&conn).expect("list must work").len(), 2);
    }

    #[test]
    fn rom_game_requires_both_paths_on_insert_and_update() {
        let mut conn = test_db();
        let mut no_rom = rom_input();
        no_rom.rom_path = None;
        assert_eq!(insert(&mut conn, &no_rom).expect_err("missing rom must fail").code(), "INVALID_INPUT");
        let mut no_emu = rom_input();
        no_emu.emulator_path = Some("  ".into());
        assert_eq!(insert(&mut conn, &no_emu).expect_err("missing emulator must fail").code(), "INVALID_INPUT");

        let game = insert(&mut conn, &rom_input()).expect("rom game must be added");
        let clearing = GamePatch {
            emulator_path: Some(String::new()),
            ..Default::default()
        };
        let error = update(&mut conn, &game.id, &clearing).expect_err("clearing emulator on a rom game must fail");
        assert_eq!(error.code(), "INVALID_INPUT");
        let kept = get(&conn, &game.id).expect("game must still exist");
        assert_eq!(kept.emulator_path.as_deref(), Some(r"C:\Emulators\snes9x.exe"));
    }
}
