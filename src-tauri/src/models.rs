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
    // --- Added in 0.3.0 (serde defaults keep older exports importable). ---
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub developer: Option<String>,
    #[serde(default)]
    pub release_year: Option<i64>,
    #[serde(default)]
    pub user_rating: i64,
    #[serde(default = "default_status")]
    pub status: String,
    #[serde(default)]
    pub notes: Option<String>,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub save_path: Option<String>,
    /// JSON array of `{ name, args }` launch presets, as stored text.
    #[serde(default)]
    pub launch_presets: Option<String>,
    /// Stash Input: off by default per game (0.4.0).
    #[serde(default)]
    pub input_enabled: bool,
    /// Stash Input profile JSON (binding names only), as stored text.
    #[serde(default)]
    pub input_profile: Option<String>,
    /// Anti-cheat detected for this game (0.4.1). Stash Input still works
    /// only after the user confirms the ban-risk warning.
    #[serde(default)]
    pub anticheat_detected: bool,
    #[serde(default)]
    pub anticheat_detail: Option<String>,
    #[serde(default)]
    pub anticheat_checked_at: Option<i64>,
    /// Emulation (launch_type "rom"): path to the ROM file.
    #[serde(default)]
    pub rom_path: Option<String>,
    /// Emulation system name (e.g. "SNES"), free-form.
    #[serde(default)]
    pub system: Option<String>,
    /// Emulation (launch_type "rom"): path to the emulator executable.
    #[serde(default)]
    pub emulator_path: Option<String>,
    /// Filled by the command layer from game_collections.
    #[serde(default)]
    pub collection_ids: Vec<String>,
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

fn default_status() -> String {
    "owned".to_string()
}

/// Normalise a free-form tag list: trim, drop empties, dedupe case-insensitively.
pub fn clean_tags(tags: &[String]) -> Vec<String> {
    let mut seen = std::collections::HashSet::new();
    let mut out = Vec::new();
    for tag in tags {
        // Tags are stored comma-joined, so commas inside a tag split it.
        for part in tag.split(',') {
            let trimmed = part.trim().to_string();
            if !trimmed.is_empty() && seen.insert(trimmed.to_lowercase()) {
                out.push(trimmed);
            }
        }
    }
    out
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Collection {
    pub id: String,
    pub name: String,
    pub created_at: i64,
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
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub developer: Option<String>,
    #[serde(default)]
    pub release_year: Option<i64>,
    #[serde(default)]
    pub user_rating: i64,
    #[serde(default = "default_status")]
    pub status: String,
    #[serde(default)]
    pub notes: Option<String>,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub save_path: Option<String>,
    #[serde(default)]
    pub launch_presets: Option<String>,
    #[serde(default)]
    pub input_enabled: Option<bool>,
    #[serde(default)]
    pub input_profile: Option<String>,
    #[serde(default)]
    pub anticheat_detected: Option<bool>,
    #[serde(default)]
    pub rom_path: Option<String>,
    #[serde(default)]
    pub system: Option<String>,
    #[serde(default)]
    pub emulator_path: Option<String>,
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
    pub description: Option<String>,
    pub developer: Option<String>,
    pub release_year: Option<i64>,
    pub user_rating: Option<i64>,
    pub status: Option<String>,
    pub notes: Option<String>,
    pub tags: Option<Vec<String>>,
    pub save_path: Option<String>,
    pub launch_presets: Option<String>,
    pub input_enabled: Option<bool>,
    pub input_profile: Option<String>,
    pub anticheat_detected: Option<bool>,
    #[serde(default)]
    pub rom_path: Option<String>,
    #[serde(default)]
    pub system: Option<String>,
    #[serde(default)]
    pub emulator_path: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DetectedGame {
    pub title: String,
    pub launch_type: String,
    pub exe_path: Option<String>,
    pub launch_url: Option<String>,
    pub working_dir: Option<String>,
    pub launch_args: Option<String>,
    pub steam_app_id: Option<i64>,
    /// Where it was found: "Steam", "Epic" or the scanned folder.
    pub source: String,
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
         total_playtime_secs, metadata_status, updated_at, \
         description, developer, release_year, user_rating, status, notes, \
         tags, save_path, launch_presets, input_enabled, input_profile, \
         anticheat_detected, anticheat_detail, anticheat_checked_at, \
         rom_path, system, emulator_path";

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
            description: row.get(20)?,
            developer: row.get(21)?,
            release_year: row.get(22)?,
            user_rating: row.get(23)?,
            status: row
                .get::<_, Option<String>>(24)?
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| "owned".to_string()),
            notes: row.get(25)?,
            tags: clean_tags(
                &row.get::<_, String>(26)?.split(',').map(str::to_string).collect::<Vec<_>>(),
            ),
            save_path: row.get(27)?,
            launch_presets: row.get(28)?,
            input_enabled: row.get::<_, i64>(29)? != 0,
            input_profile: row.get(30)?,
            anticheat_detected: row.get::<_, i64>(31)? != 0,
            anticheat_detail: row.get(32)?,
            anticheat_checked_at: row.get(33)?,
            rom_path: row.get(34)?,
            system: row.get(35)?,
            emulator_path: row.get(36)?,
            collection_ids: Vec::new(),
            artwork: Vec::new(),
            unread_news: false,
        })
    }
}
