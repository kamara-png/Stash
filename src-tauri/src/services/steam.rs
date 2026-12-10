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
