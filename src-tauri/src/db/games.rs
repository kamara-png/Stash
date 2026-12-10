use rusqlite::Connection;

use crate::error::AppResult;
use crate::models::Game;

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
