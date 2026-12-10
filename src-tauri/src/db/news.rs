use std::collections::HashSet;

use rusqlite::Connection;

use crate::error::AppResult;
use crate::models::NewsItem;

const MAX_ITEMS_PER_GAME: i64 = 30;

/// Insert items, keeping the existing read flag on duplicates.
pub fn upsert_items(conn: &Connection, items: &[NewsItem]) -> AppResult<()> {
    let tx = conn.unchecked_transaction()?;
    for item in items {
        tx.execute(
            "INSERT INTO news_items (id, game_id, title, url, author, source_label,
                    is_official, summary, image_url, published_at, fetched_at, read)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, 0)
             ON CONFLICT(id) DO UPDATE SET
                title = excluded.title,
                url = excluded.url,
                author = excluded.author,
                source_label = excluded.source_label,
                is_official = excluded.is_official,
                summary = excluded.summary,
                image_url = excluded.image_url,
                published_at = excluded.published_at,
                fetched_at = excluded.fetched_at",
            rusqlite::params![
                item.id,
                item.game_id,
                item.title,
                item.url,
                item.author,
                item.source_label,
                i64::from(item.is_official),
                item.summary,
                item.image_url,
                item.published_at,
                item.fetched_at,
            ],
        )?;
    }
    tx.commit()?;
    Ok(())
}

/// Keep only the newest `MAX_ITEMS_PER_GAME` items for a game.
pub fn prune(conn: &Connection, game_id: &str) -> AppResult<()> {
    conn.execute(
        "DELETE FROM news_items WHERE game_id = ?1 AND id NOT IN (
            SELECT id FROM news_items WHERE game_id = ?1
            ORDER BY published_at DESC LIMIT ?2
        )",
        rusqlite::params![game_id, MAX_ITEMS_PER_GAME],
    )?;
    Ok(())
}

fn item_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<NewsItem> {
    Ok(NewsItem {
        id: row.get(0)?,
        game_id: row.get(1)?,
        title: row.get(2)?,
        url: row.get(3)?,
        author: row.get(4)?,
        source_label: row.get(5)?,
        is_official: row.get::<_, i64>(6)? != 0,
        summary: row.get(7)?,
        image_url: row.get(8)?,
        published_at: row.get(9)?,
        fetched_at: row.get(10)?,
        read: row.get::<_, i64>(11)? != 0,
    })
}

const COLUMNS: &str = "id, game_id, title, url, author, source_label, is_official, \
                       summary, image_url, published_at, fetched_at, read";

pub fn list(
    conn: &Connection,
    game_id: Option<&str>,
    official_only: bool,
    unread_only: bool,
    limit: Option<i64>,
) -> AppResult<Vec<NewsItem>> {
    let mut sql = format!("SELECT {COLUMNS} FROM news_items WHERE 1 = 1");
    if game_id.is_some() {
        sql.push_str(" AND game_id = :game");
    }
    if official_only {
        sql.push_str(" AND is_official = 1");
    }
    if unread_only {
        sql.push_str(" AND read = 0");
    }
    sql.push_str(" ORDER BY published_at DESC");
    if let Some(limit) = limit {
        sql.push_str(&format!(" LIMIT {limit}"));
    }

    let mut stmt = conn.prepare(&sql)?;
    // Kept alive until after the query so the borrowed parameter stays valid.
    let owned_game_id = game_id.map(str::to_string);
    let mut params: Vec<(&str, &dyn rusqlite::ToSql)> = Vec::new();
    if let Some(game_id) = &owned_game_id {
        params.push((":game", game_id));
    }
    let rows = stmt.query_map(params.as_slice(), item_from_row)?;
    let mut items = Vec::new();
    for row in rows {
        items.push(row?);
    }
    Ok(items)
}

pub fn mark_read(conn: &Connection, ids: &[String]) -> AppResult<()> {
    let tx = conn.unchecked_transaction()?;
    for id in ids {
        tx.execute("UPDATE news_items SET read = 1 WHERE id = ?1", [id])?;
    }
    tx.commit()?;
    Ok(())
}

pub fn log_fetch(conn: &Connection, game_id: &str, at: i64, status: &str) -> AppResult<()> {
    conn.execute(
        "INSERT INTO news_fetch_log (game_id, last_fetched_at, last_status)
         VALUES (?1, ?2, ?3)
         ON CONFLICT(game_id) DO UPDATE SET
            last_fetched_at = excluded.last_fetched_at,
            last_status = excluded.last_status",
        rusqlite::params![game_id, at, status],
    )?;
    Ok(())
}

pub fn last_fetched(conn: &Connection, game_id: Option<&str>) -> AppResult<Option<i64>> {
    let value = match game_id {
        Some(game_id) => conn.query_row(
            "SELECT last_fetched_at FROM news_fetch_log WHERE game_id = ?1",
            [game_id],
            |row| row.get(0),
        ),
        None => conn.query_row(
            "SELECT MAX(last_fetched_at) FROM news_fetch_log",
            [],
            |row| row.get(0),
        ),
    };
    match value {
        Ok(value) => Ok(value),
        Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
        Err(error) => Err(error.into()),
    }
}

/// A game that needs a news refresh: id, title, Steam AppID, news source.
pub type StaleGame = (String, String, Option<i64>, Option<String>);

/// Games whose news is stale, most recently played first.
pub fn games_needing_refresh(
    conn: &Connection,
    older_than: i64,
) -> AppResult<Vec<StaleGame>> {
    let mut stmt = conn.prepare(
        "SELECT g.id, g.title, g.steam_app_id, g.news_source
         FROM games g
         LEFT JOIN news_fetch_log l ON l.game_id = g.id
         WHERE g.news_source != 'off'
           AND (l.last_fetched_at IS NULL OR l.last_fetched_at < ?1)
         ORDER BY g.last_played_at DESC NULLS LAST, g.added_at DESC",
    )?;
    let rows = stmt.query_map([older_than], |row| {
        Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?))
    })?;
    let mut games = Vec::new();
    for row in rows {
        games.push(row?);
    }
    Ok(games)
}

/// Game ids with unread official news newer than `since`.
pub fn unread_official_game_ids(conn: &Connection, since: i64) -> AppResult<HashSet<String>> {
    let mut stmt = conn.prepare(
        "SELECT DISTINCT game_id FROM news_items
         WHERE read = 0 AND is_official = 1 AND published_at >= ?1",
    )?;
    let rows = stmt.query_map([since], |row| row.get::<_, String>(0))?;
    let mut ids = HashSet::new();
    for row in rows {
        ids.insert(row?);
    }
    Ok(ids)
}

pub fn clear(conn: &Connection) -> AppResult<()> {
    conn.execute("DELETE FROM news_items", [])?;
    conn.execute("DELETE FROM news_fetch_log", [])?;
    Ok(())
}
