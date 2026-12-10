use std::collections::HashMap;

use rusqlite::{Connection, OptionalExtension};

use crate::error::AppResult;
use crate::models::{Artwork, Game};

pub fn for_games(conn: &Connection, games: &mut [Game]) -> AppResult<()> {
    let mut stmt = conn.prepare(
        "SELECT game_id, kind, source, remote_id, remote_url, local_path, thumb_path,
                width, height, updated_at
         FROM artwork",
    )?;
    let rows = stmt.query_map([], |row| {
        Ok((
            row.get::<_, String>(0)?,
            Artwork {
                kind: row.get(1)?,
                source: row.get(2)?,
                remote_id: row.get(3)?,
                remote_url: row.get(4)?,
                local_path: row.get(5)?,
                thumb_path: row.get(6)?,
                width: row.get(7)?,
                height: row.get(8)?,
                updated_at: row.get(9)?,
            },
        ))
    })?;

    let mut by_game: HashMap<String, Vec<Artwork>> = HashMap::new();
    for row in rows {
        let (game_id, artwork) = row?;
        by_game.entry(game_id).or_default().push(artwork);
    }
    for game in games {
        game.artwork = by_game.remove(&game.id).unwrap_or_default();
    }
    Ok(())
}

pub fn upsert(conn: &Connection, game_id: &str, artwork: &Artwork) -> AppResult<()> {
    conn.execute(
        "INSERT INTO artwork (game_id, kind, source, remote_id, remote_url, local_path,
                              thumb_path, width, height, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
         ON CONFLICT(game_id, kind) DO UPDATE SET
            source = excluded.source,
            remote_id = excluded.remote_id,
            remote_url = excluded.remote_url,
            local_path = excluded.local_path,
            thumb_path = excluded.thumb_path,
            width = excluded.width,
            height = excluded.height,
            updated_at = excluded.updated_at",
        rusqlite::params![
            game_id,
            artwork.kind,
            artwork.source,
            artwork.remote_id,
            artwork.remote_url,
            artwork.local_path,
            artwork.thumb_path,
            artwork.width,
            artwork.height,
            artwork.updated_at,
        ],
    )?;
    Ok(())
}

pub fn get(conn: &Connection, game_id: &str, kind: &str) -> AppResult<Option<Artwork>> {
    let found = conn
        .query_row(
            "SELECT kind, source, remote_id, remote_url, local_path, thumb_path,
                    width, height, updated_at
             FROM artwork WHERE game_id = ?1 AND kind = ?2",
            rusqlite::params![game_id, kind],
            |row| {
                Ok(Artwork {
                    kind: row.get(0)?,
                    source: row.get(1)?,
                    remote_id: row.get(2)?,
                    remote_url: row.get(3)?,
                    local_path: row.get(4)?,
                    thumb_path: row.get(5)?,
                    width: row.get(6)?,
                    height: row.get(7)?,
                    updated_at: row.get(8)?,
                })
            },
        )
        .optional()?;
    Ok(found)
}

pub fn delete(conn: &Connection, game_id: &str, kind: &str) -> AppResult<()> {
    conn.execute(
        "DELETE FROM artwork WHERE game_id = ?1 AND kind = ?2",
        rusqlite::params![game_id, kind],
    )?;
    Ok(())
}

pub fn set_metadata_status(
    conn: &Connection,
    game_id: &str,
    status: &str,
    updated_at: i64,
) -> AppResult<()> {
    conn.execute(
        "UPDATE games SET metadata_status = ?2, updated_at = ?3 WHERE id = ?1",
        rusqlite::params![game_id, status, updated_at],
    )?;
    Ok(())
}

pub fn set_remote_ids(
    conn: &Connection,
    game_id: &str,
    sgdb_game_id: Option<i64>,
    steam_app_id: Option<i64>,
    updated_at: i64,
) -> AppResult<()> {
    conn.execute(
        "UPDATE games SET sgdb_game_id = COALESCE(?2, sgdb_game_id),
            steam_app_id = COALESCE(?3, steam_app_id), updated_at = ?4
         WHERE id = ?1",
        rusqlite::params![game_id, sgdb_game_id, steam_app_id, updated_at],
    )?;
    Ok(())
}
