//! Rust structs mirrored by `src/types` on the frontend. serde's camelCase
//! rename keeps the wire format identical on both sides.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Game {
    pub id: String,
    pub title: String,
    pub sort_title: Option<String>,
    pub launch_type: String,
    pub exe_path: Option<String>,
    pub launch_url: Option<String>,
    pub working_dir: Option<String>,
    pub launch_args: Option<String>,
    pub track_process: Option<String>,
    pub run_as_admin: bool,
    pub steam_app_id: Option<i64>,
    pub sgdb_game_id: Option<i64>,
    pub news_source: String,
    pub favorite: bool,
    pub hidden: bool,
    pub added_at: i64,
    pub last_played_at: Option<i64>,
    pub total_playtime_secs: i64,
    pub metadata_status: String,
    pub updated_at: i64,
    /// Filled by the command layer from the artwork table, not a column.
    #[serde(default)]
    pub artwork: Vec<Artwork>,
    /// Filled by the command layer: unread official news from the last week.
    #[serde(default)]
    pub unread_news: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Artwork {
    pub kind: String,
    pub source: String,
    pub remote_id: Option<i64>,
    pub remote_url: Option<String>,
    pub local_path: String,
    pub thumb_path: Option<String>,
    pub width: Option<i64>,
    pub height: Option<i64>,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NewsItem {
    pub id: String,
    pub game_id: String,
    pub title: String,
    pub url: String,
    pub author: Option<String>,
    pub source_label: Option<String>,
    pub is_official: bool,
    pub summary: Option<String>,
    pub image_url: Option<String>,
    pub published_at: i64,
    pub fetched_at: i64,
    pub read: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameInput {
    pub title: String,
    pub launch_type: String,
    pub exe_path: Option<String>,
    pub launch_url: Option<String>,
    pub working_dir: Option<String>,
    pub launch_args: Option<String>,
    pub track_process: Option<String>,
    pub run_as_admin: bool,
    pub steam_app_id: Option<i64>,
    pub sgdb_game_id: Option<i64>,
    pub news_source: Option<String>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GamePatch {
    pub title: Option<String>,
    pub exe_path: Option<String>,
    pub launch_url: Option<String>,
    pub working_dir: Option<String>,
    pub launch_args: Option<String>,
    pub track_process: Option<String>,
    pub run_as_admin: Option<bool>,
    pub steam_app_id: Option<i64>,
    pub sgdb_game_id: Option<i64>,
    pub news_source: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ShortcutInfo {
    pub title: String,
    pub launch_type: String,
    pub exe_path: Option<String>,
    pub launch_url: Option<String>,
    pub launch_args: Option<String>,
    pub working_dir: Option<String>,
}

impl Game {
    /// The single SELECT used by every game query. Keeping the column order in
    /// one place prevents the row mapper and the query from drifting apart.
    pub const COLUMNS: &'static str =
        "id, title, sort_title, launch_type, exe_path, launch_url, working_dir, \
         launch_args, track_process, run_as_admin, steam_app_id, sgdb_game_id, \
         news_source, favorite, hidden, added_at, last_played_at, \
         total_playtime_secs, metadata_status, updated_at";

    pub fn from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<Self> {
        Ok(Self {
            id: row.get(0)?,
            title: row.get(1)?,
            sort_title: row.get(2)?,
            launch_type: row.get(3)?,
            exe_path: row.get(4)?,
            launch_url: row.get(5)?,
            working_dir: row.get(6)?,
            launch_args: row.get(7)?,
            track_process: row.get(8)?,
            run_as_admin: row.get::<_, i64>(9)? != 0,
            steam_app_id: row.get(10)?,
            sgdb_game_id: row.get(11)?,
            news_source: row.get(12)?,
            favorite: row.get::<_, i64>(13)? != 0,
            hidden: row.get::<_, i64>(14)? != 0,
            added_at: row.get(15)?,
            last_played_at: row.get(16)?,
            total_playtime_secs: row.get(17)?,
            metadata_status: row.get(18)?,
            updated_at: row.get(19)?,
            artwork: Vec::new(),
            unread_news: false,
        })
    }
}
