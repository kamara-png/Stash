use rusqlite::Connection;
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::models::{Collection, Game};

pub fn list(conn: &Connection) -> AppResult<Vec<Collection>> {
    let mut stmt = conn.prepare("SELECT id, name, created_at FROM collections ORDER BY name COLLATE NOCASE ASC")?;
    let rows = stmt.query_map([], |row| {
        Ok(Collection { id: row.get(0)?, name: row.get(1)?, created_at: row.get(2)? })
    })?;
    let mut out = Vec::new();
    for row in rows { out.push(row?); }
    Ok(out)
}

pub fn create(conn: &Connection, name: &str) -> AppResult<Collection> {
    let name = name.trim();
    if name.is_empty() { return Err(AppError::invalid("A collection name is required")); }
    let existing: Option<String> = conn.query_row(
        "SELECT id FROM collections WHERE lower(name) = lower(?1)", [name], |r| r.get(0),
    ).ok();
    if let Some(id) = existing {
        // Reuse the existing collection rather than creating a duplicate.
        let created_at: i64 = conn.query_row("SELECT created_at FROM collections WHERE id = ?1", [&id], |r| r.get(0))?;
        return Ok(Collection { id, name: name.to_string(), created_at });
    }
    let id = Uuid::new_v4().to_string();
    let now = crate::db::games::now_secs();
    conn.execute("INSERT INTO collections (id, name, created_at) VALUES (?1, ?2, ?3)", rusqlite::params![id, name, now])?;
    Ok(Collection { id, name: name.to_string(), created_at: now })
}

/// Replace a game's collection memberships wholesale.
pub fn set_for_game(conn: &mut Connection, game_id: &str, collection_ids: &[String]) -> AppResult<()> {
    let exists: i64 = conn.query_row("SELECT 1 FROM games WHERE id = ?1", [game_id], |r| r.get(0))
        .map_err(|_| AppError::not_found("Game not found"))?;
    let _ = exists;
    let tx = conn.transaction()?;
    tx.execute("DELETE FROM game_collections WHERE game_id = ?1", [game_id])?;
    for cid in collection_ids {
        // INSERT OR IGNORE silently drops ids of deleted collections.
        tx.execute("INSERT OR IGNORE INTO game_collections (game_id, collection_id) VALUES (?1, ?2)",
            rusqlite::params![game_id, cid])?;
    }
    tx.commit()?;
    Ok(())
}

pub fn for_games(conn: &Connection, games: &mut [Game]) -> AppResult<()> {
    let mut stmt = conn.prepare("SELECT game_id, collection_id FROM game_collections")?;
    let rows = stmt.query_map([], |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)))?;
    let mut by_game: std::collections::HashMap<String, Vec<String>> = std::collections::HashMap::new();
    for row in rows {
        let (gid, cid) = row?;
        by_game.entry(gid).or_default().push(cid);
    }
    for game in games {
        game.collection_ids = by_game.remove(&game.id).unwrap_or_default();
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::games::insert;
    use crate::models::GameInput;

    #[test]
    fn collections_dedupe_by_name_and_attach_to_games() {
        let mut conn = Connection::open_in_memory().expect("in-memory db");
        crate::db::migrations::run(&mut conn).expect("migrations");
        let a = create(&conn, "Favorites").expect("create");
        let b = create(&conn, "favorites").expect("create again");
        assert_eq!(a.id, b.id, "same name reuses the collection");
        assert_eq!(list(&conn).expect("list").len(), 1);

        let game = insert(&mut conn, &GameInput {
            title: "Hades".into(), launch_type: "exe".into(),
            exe_path: Some(r"C:\Games\Hades.exe".into()), launch_url: None,
            working_dir: None, launch_args: None, track_process: None,
            run_as_admin: false, steam_app_id: None, sgdb_game_id: None,
            news_source: None, description: None, developer: None,
            release_year: None, user_rating: 0, status: "owned".into(),
            notes: None, tags: vec![], save_path: None, launch_presets: None,
            input_enabled: None, input_profile: None, anticheat_detected: None,
            rom_path: None, system: None, emulator_path: None,
        }).expect("game");
        set_for_game(&mut conn, &game.id, std::slice::from_ref(&a.id)).expect("attach");
        let mut games = vec![game];
        for_games(&conn, &mut games).expect("decorate");
        assert_eq!(games[0].collection_ids, vec![a.id.clone()]);

        set_for_game(&mut conn, &games[0].id, &[]).expect("detach all");
        let mut games2 = vec![crate::db::games::get(&conn, &games[0].id).expect("get")];
        for_games(&conn, &mut games2).expect("decorate");
        assert!(games2[0].collection_ids.is_empty());
    }
}
