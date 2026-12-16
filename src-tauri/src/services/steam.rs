//! Steam helpers: store search for the AppID and the news endpoint URL.
//! Both endpoints were verified on 2026-12-10 and need no API key.

use serde::Deserialize;

use crate::error::{AppError, AppResult};

const STORE_SEARCH: &str = "https://store.steampowered.com/api/storesearch/";

#[derive(Debug, Deserialize)]
struct StoreSearchResponse {
    #[serde(default)]
    items: Vec<StoreItem>,
}

#[derive(Debug, Deserialize)]
struct StoreItem {
    id: i64,
    name: String,
}

/// Lowercase, drop trademark symbols and punctuation, collapse spaces.
pub fn normalize_name(name: &str) -> String {
    let cleaned: String = name
        .to_lowercase()
        .chars()
        .filter(|c| !matches!(c, '™' | '®' | '©'))
        .map(|c| if c.is_alphanumeric() { c } else { ' ' })
        .collect();
    cleaned.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Steam AppID from a `steam://rungameid/{id}` URL.
pub fn app_id_from_url(url: &str) -> Option<i64> {
    let rest = url.strip_prefix("steam://")?;
    let id = rest.strip_prefix("rungameid/")?;
    id.split(['/', '?', '&']).next()?.parse().ok()
}

/// Accept a store result only when its name matches exactly after cleaning.
pub fn pick_exact_match(title: &str, items: &[(i64, String)]) -> Option<i64> {
    let wanted = normalize_name(title);
    items
        .iter()
        .find(|(_, name)| normalize_name(name) == wanted)
        .map(|(id, _)| *id)
}

pub async fn search_app_id(http: &reqwest::Client, title: &str) -> AppResult<Option<i64>> {
    let response = http
        .get(STORE_SEARCH)
        .query(&[("term", title), ("l", "english"), ("cc", "US")])
        .send()
        .await
        .map_err(|error| AppError::network(format!("Steam store search failed: {error}")))?;
    if !response.status().is_success() {
        return Ok(None);
    }
    let parsed: StoreSearchResponse = response
        .json()
        .await
        .map_err(|error| AppError::network(format!("Unexpected Steam response: {error}")))?;
    let items: Vec<(i64, String)> = parsed
        .items
        .into_iter()
        .map(|item| (item.id, item.name))
        .collect();
    Ok(pick_exact_match(title, &items))
}

/// First trailer MP4 for a Steam game, from the public storefront API.
pub async fn fetch_trailer(http: &reqwest::Client, app_id: i64) -> AppResult<Option<String>> {
    let url = format!(
        "https://store.steampowered.com/api/appdetails?appids={app_id}&filters=movies&cc=US&l=english"
    );
    let response = http.get(&url).send().await
        .map_err(|e| AppError::network(format!("Steam store request failed: {e}")))?;
    if !response.status().is_success() { return Ok(None); }
    let value: serde_json::Value = response.json().await
        .map_err(|e| AppError::network(format!("Unexpected Steam response: {e}")))?;
    let movies = value
        .get(app_id.to_string())
        .and_then(|v| v.get("data"))
        .and_then(|v| v.get("movies"))
        .and_then(|v| v.as_array());
    let Some(movies) = movies else { return Ok(None) };
    for movie in movies {
        if let Some(mp4) = movie.get("mp4").and_then(|m| m.get("max")).and_then(|v| v.as_str()) {
            return Ok(Some(mp4.to_string()));
        }
        if let Some(mp4) = movie.get("mp4").and_then(|m| m.get("480")).and_then(|v| v.as_str()) {
            return Ok(Some(mp4.to_string()));
        }
    }
    Ok(None)
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AchievementSummary {
    pub unlocked: i64,
    pub total: i64,
    /// Most recently unlocked achievement display names (best effort).
    pub recent: Vec<String>,
}

/// Real player achievements. Needs the user's own Steam Web API key and
/// SteamID64 (Settings → Steam). Returns None when not configured or when
/// Steam reports the profile/achievements as private.
pub async fn fetch_player_achievements(
    http: &reqwest::Client,
    api_key: &str,
    steam_id: &str,
    app_id: i64,
) -> AppResult<Option<AchievementSummary>> {
    let url = "https://api.steampowered.com/ISteamUserStats/GetPlayerAchievements/v1/";
    let response = http
        .get(url)
        .query(&[("appid", app_id.to_string()), ("key", api_key.to_string()), ("steamid", steam_id.to_string())])
        .send().await
        .map_err(|e| AppError::network(format!("Steam achievements request failed: {e}")))?;
    if !response.status().is_success() { return Ok(None); }
    let value: serde_json::Value = response.json().await
        .map_err(|e| AppError::network(format!("Unexpected Steam response: {e}")))?;
    let achievements = value
        .get("playerstats").and_then(|v| v.get("achievements"))
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    if achievements.is_empty() && value.get("playerstats").is_none() {
        return Ok(None);
    }
    let total = achievements.len() as i64;
    let unlocked_entries: Vec<&serde_json::Value> = achievements.iter()
        .filter(|a| a.get("achieved").and_then(|v| v.as_i64()).unwrap_or(0) == 1)
        .collect();
    let unlocked = unlocked_entries.len() as i64;

    // Display names live in the schema endpoint; merge best-effort.
    let mut names: std::collections::HashMap<String, String> = std::collections::HashMap::new();
    let schema_url = "https://api.steampowered.com/ISteamUserStats/GetSchemaForGame/v2/";
    if let Ok(resp) = http.get(schema_url)
        .query(&[("appid", app_id.to_string()), ("key", api_key.to_string())])
        .send().await
        && resp.status().is_success()
        && let Ok(schema) = resp.json::<serde_json::Value>().await
        && let Some(list) = schema.get("game").and_then(|g| g.get("availableGameStats"))
            .and_then(|g| g.get("achievements")).and_then(|v| v.as_array())
    {
        for ach in list {
            let (Some(name), Some(display)) = (
                ach.get("name").and_then(|v| v.as_str()),
                ach.get("displayName").and_then(|v| v.as_str()),
            ) else { continue };
            names.insert(name.to_string(), display.to_string());
        }
    }

    let mut recent: Vec<(i64, String)> = unlocked_entries.iter().map(|a| {
        let api_name = a.get("apiname").and_then(|v| v.as_str()).unwrap_or_default().to_string();
        let label = names.get(&api_name).cloned().unwrap_or(api_name);
        (a.get("unlocktime").and_then(|v| v.as_i64()).unwrap_or(0), label)
    }).collect();
    recent.sort_by_key(|(t, _)| std::cmp::Reverse(*t));
    Ok(Some(AchievementSummary {
        unlocked,
        total,
        recent: recent.into_iter().take(5).map(|(_, label)| label).collect(),
    }))
}

pub fn news_url(app_id: i64, count: u32, max_length: u32) -> String {
    format!(
        "https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid={app_id}&count={count}&maxlength={max_length}&format=json"
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalises_names_for_matching() {
        assert_eq!(normalize_name("Hades™ II"), "hades ii");
        assert_eq!(normalize_name("The Witcher® 3: Wild Hunt"), "the witcher 3 wild hunt");
    }

    #[test]
    fn only_exact_names_are_accepted() {
        let items = vec![
            (1, "Portal Knights".to_string()),
            (2, "Portal 2".to_string()),
            (3, "Portal".to_string()),
        ];
        assert_eq!(pick_exact_match("Portal", &items), Some(3));
        assert_eq!(pick_exact_match("Portal 3", &items), None);
    }

    #[test]
    fn reads_app_ids_from_steam_urls() {
        assert_eq!(app_id_from_url("steam://rungameid/620"), Some(620));
        assert_eq!(app_id_from_url("steam://rungameid/620//"), Some(620));
        assert_eq!(app_id_from_url("steam://open/bigpicture"), None);
        assert_eq!(app_id_from_url("https://store.steampowered.com/app/620"), None);
    }
}
