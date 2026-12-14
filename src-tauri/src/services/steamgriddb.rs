//! SteamGridDB API v2 client (verified 2026-12-10 against
//! https://steamgriddb.com/api). The key is only ever sent to this host.

use std::time::Duration;

use reqwest::{Client, StatusCode};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};

use crate::error::{AppError, AppResult};

// steamgriddb.com 301-redirects to www, so call the canonical host directly.
pub const BASE_URL: &str = "https://www.steamgriddb.com/api/v2";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SgdbGame {
    pub id: i64,
    pub name: String,
    #[serde(default)]
    pub release_date: Option<i64>,
    #[serde(default)]
    pub year: Option<i64>,
    #[serde(default)]
    pub thumb: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct SgdbImage {
    pub id: i64,
    #[serde(default)]
    pub score: i64,
    #[serde(default)]
    pub style: Option<String>,
    pub url: String,
    #[serde(default)]
    pub thumb: Option<String>,
    #[serde(default)]
    pub width: i64,
    #[serde(default)]
    pub height: i64,
    #[serde(default)]
    pub mime: Option<String>,
}

#[derive(Debug, Deserialize)]
struct Envelope<T> {
    success: bool,
    data: Option<T>,
    errors: Option<Vec<String>>,
}

/// The five kinds of artwork Stash stores.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum ArtworkKind {
    Grid,
    Wide,
    Hero,
    Logo,
    Icon,
}

impl ArtworkKind {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Grid => "grid",
            Self::Wide => "wide",
            Self::Hero => "hero",
            Self::Logo => "logo",
            Self::Icon => "icon",
        }
    }

    pub fn parse(value: &str) -> AppResult<Self> {
        match value {
            "grid" => Ok(Self::Grid),
            "wide" => Ok(Self::Wide),
            "hero" => Ok(Self::Hero),
            "logo" => Ok(Self::Logo),
            "icon" => Ok(Self::Icon),
            _ => Err(AppError::invalid("Unknown artwork kind")),
        }
    }

    /// API path segment for listing this kind.
    fn endpoint(self) -> &'static str {
        match self {
            // Horizontal covers are landscape grids on SteamGridDB.
            Self::Grid | Self::Wide => "grids",
            Self::Hero => "heroes",
            Self::Logo => "logos",
            Self::Icon => "icons",
        }
    }

    /// Preferred dimensions, best first. Empty means no dimension filter.
    pub fn dimensions(self) -> &'static [&'static str] {
        match self {
            Self::Grid => &["600x900", "342x482", "660x930"],
            Self::Wide => &["920x430", "460x215"],
            Self::Hero => &["1920x620", "3840x1240"],
            Self::Logo | Self::Icon => &[],
        }
    }
}

/// Does an image's actual aspect ratio belong to this kind? The API is asked
/// for exact dimensions, but this is the guarantee: a portrait cover can
/// never pass as a horizontal cover (or vice versa), whatever the API or a
/// fallback returns. Ratios follow SteamGridDB's own size enums.
pub fn matches_dimensions(kind: ArtworkKind, width: i64, height: i64) -> bool {
    if width <= 0 || height <= 0 {
        return false;
    }
    let ratio = width as f64 / height as f64;
    match kind {
        ArtworkKind::Grid => (0.60..=0.75).contains(&ratio),
        ArtworkKind::Wide => (2.0..=2.3).contains(&ratio),
        ArtworkKind::Hero => (2.4..=3.4).contains(&ratio),
        ArtworkKind::Logo | ArtworkKind::Icon => true,
    }
}

/// Pick the best image: an official style wins, otherwise the highest score.
pub fn pick_best(images: &[SgdbImage]) -> Option<&SgdbImage> {
    images
        .iter()
        .max_by_key(|image| {
            let official = image.style.as_deref() == Some("official");
            (official, image.score)
        })
}

pub fn is_sgdb_url(url: &str) -> bool {
    reqwest::Url::parse(url)
        .ok()
        .and_then(|parsed| parsed.host_str().map(str::to_string))
        .is_some_and(|host| host == "steamgriddb.com" || host.ends_with(".steamgriddb.com"))
}

#[derive(Clone)]
pub struct Sgdb {
    http: Client,
    key: String,
}

impl Sgdb {
    pub fn new(http: Client, key: String) -> Self {
        Self { http, key }
    }

    fn url(&self, path: &str) -> AppResult<reqwest::Url> {
        reqwest::Url::parse(&format!("{BASE_URL}{path}"))
            .map_err(|error| AppError::internal(format!("Bad SteamGridDB URL: {error}")))
    }

    /// GET with a 15 second timeout (from the shared client) and up to two
    /// retries with backoff on 429 / 5xx.
    async fn get<T: DeserializeOwned>(
        &self,
        url: reqwest::Url,
        query: &[(&str, &str)],
    ) -> AppResult<T> {
        let mut attempt = 0u32;
        loop {
            let response = self
                .http
                .get(url.clone())
                .query(query)
                .header("Authorization", format!("Bearer {}", self.key))
                .send()
                .await
                .map_err(|error| AppError::network(format!("SteamGridDB is unreachable: {error}")))?;

            let status = response.status();
            if (status == StatusCode::TOO_MANY_REQUESTS || status.is_server_error())
                && attempt < 2
            {
                attempt += 1;
                let backoff = Duration::from_secs(if attempt == 1 { 1 } else { 3 });
                tracing::warn!(%status, ?backoff, "SteamGridDB asked us to slow down; retrying");
                tokio::time::sleep(backoff).await;
                continue;
            }
            if status == StatusCode::UNAUTHORIZED {
                return Err(AppError::invalid("SteamGridDB rejected the API key"));
            }
            if !status.is_success() {
                // The API explains bad requests in the body; keep it short and
                // never include the request (the key lives in a header).
                let detail = response
                    .text()
                    .await
                    .unwrap_or_default()
                    .chars()
                    .take(200)
                    .collect::<String>();
                let message = if detail.trim().is_empty() {
                    format!("SteamGridDB returned HTTP {status}")
                } else {
                    format!("SteamGridDB returned HTTP {status}: {detail}")
                };
                return if status.is_client_error() {
                    Err(AppError::invalid(message))
                } else {
                    Err(AppError::network(message))
                };
            }

            let envelope: Envelope<T> = response.json().await.map_err(|error| {
                AppError::network(format!("Unexpected SteamGridDB response: {error}"))
            })?;
            if !envelope.success {
                return Err(AppError::network(
                    envelope
                        .errors
                        .map(|errors| errors.join(", "))
                        .unwrap_or_else(|| "SteamGridDB request failed".to_string()),
                ));
            }
            return envelope
                .data
                .ok_or_else(|| AppError::network("SteamGridDB returned no data"));
        }
    }

    /// Autocomplete search used by the Add Game form and Settings.
    pub async fn search_games(&self, term: &str) -> AppResult<Vec<SgdbGame>> {
        // No trailing slash here: pushing after one would create a double
        // slash, which SteamGridDB answers with 404.
        let mut url = self.url("/search/autocomplete")?;
        url.path_segments_mut()
            .map_err(|_| AppError::internal("Bad SteamGridDB search URL"))?
            .push(term);
        let games: Vec<SgdbGame> = self.get(url, &[]).await?;
        Ok(games)
    }

    /// Autocomplete plus a small cover thumbnail for the first `limit` games,
    /// fetched in parallel. Used by the Add Game form.
    pub async fn search_with_thumbs(
        &self,
        term: &str,
        limit: usize,
    ) -> AppResult<Vec<SgdbGame>> {
        let mut games = self.search_games(term).await?;
        games.truncate(limit);
        for game in &mut games {
            game.year = game.year.or_else(|| {
                game.release_date.and_then(|date| {
                    chrono::DateTime::from_timestamp(date, 0)
                        .map(|dt| chrono::Datelike::year(&dt) as i64)
                })
            });
        }

        let mut set = tokio::task::JoinSet::new();
        for (index, game) in games.iter().enumerate() {
            let client = self.clone();
            let id = game.id;
            set.spawn(async move {
                let images = client
                    .list_images(ArtworkKind::Grid, id, 0, &["600x900"])
                    .await
                    .ok();
                let thumb = images.and_then(|images| {
                    images
                        .into_iter()
                        .next()
                        .map(|image| image.thumb.unwrap_or(image.url))
                });
                (index, thumb)
            });
        }
        while let Some(joined) = set.join_next().await {
            if let Ok((index, thumb)) = joined
                && let Some(game) = games.get_mut(index)
            {
                game.thumb = thumb;
            }
        }
        Ok(games)
    }

    /// Artwork alternatives for one kind, 50 per API page (24 shown at a time).
    pub async fn list_images(
        &self,
        kind: ArtworkKind,
        game_id: i64,
        page: u32,
        dimensions: &[&str],
    ) -> AppResult<Vec<SgdbImage>> {
        let url = self.url(&format!("/{}/game/{game_id}", kind.endpoint()))?;
        let mut query: Vec<(&str, &str)> = vec![
            ("nsfw", "false"),
            ("humor", "false"),
            ("types", "static"),
            ("page", "0"),
        ];
        let page_string = page.to_string();
        query[3].1 = &page_string;
        let joined = dimensions.join(",");
        if !joined.is_empty() {
            query.push(("dimensions", &joined));
        }
        let images: Vec<SgdbImage> = self.get(url, &query).await?;
        Ok(images)
    }

    /// Download an image from a SteamGridDB CDN URL.
    pub async fn download(&self, url: &str) -> AppResult<Vec<u8>> {
        if !is_sgdb_url(url) {
            return Err(AppError::invalid("Refusing to download from a non-SteamGridDB URL"));
        }
        let response = self
            .http
            .get(url)
            .send()
            .await
            .map_err(|error| AppError::network(format!("Could not download artwork: {error}")))?;
        if !response.status().is_success() {
            return Err(AppError::network(format!(
                "Artwork download failed with HTTP {}",
                response.status()
            )));
        }
        let bytes = response
            .bytes()
            .await
            .map_err(|error| AppError::network(format!("Could not read artwork: {error}")))?;
        Ok(bytes.to_vec())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn image(id: i64, score: i64, style: Option<&str>) -> SgdbImage {
        SgdbImage {
            id,
            score,
            style: style.map(str::to_string),
            url: format!("https://cdn2.steamgriddb.com/file/{id}.png"),
            thumb: None,
            width: 600,
            height: 900,
            mime: Some("image/png".into()),
        }
    }

    #[test]
    fn official_style_beats_a_higher_score() {
        let images = vec![
            image(1, 900, Some("alternate")),
            image(2, 10, Some("official")),
            image(3, 500, None),
        ];
        assert_eq!(pick_best(&images).map(|image| image.id), Some(2));
    }

    #[test]
    fn highest_score_wins_without_official_images() {
        let images = vec![image(1, 100, None), image(2, 300, Some("white"))];
        assert_eq!(pick_best(&images).map(|image| image.id), Some(2));
        assert!(pick_best(&[]).is_none());
    }

    #[test]
    fn dimension_gate_keeps_each_kind_to_its_own_shape() {
        // Horizontal covers are exactly 920x430 / 460x215 on SteamGridDB.
        assert!(matches_dimensions(ArtworkKind::Wide, 920, 430));
        assert!(matches_dimensions(ArtworkKind::Wide, 460, 215));
        assert!(!matches_dimensions(ArtworkKind::Wide, 600, 900)); // portrait cover
        assert!(!matches_dimensions(ArtworkKind::Wide, 1920, 620)); // hero banner
        // Portrait covers stay portrait.
        assert!(matches_dimensions(ArtworkKind::Grid, 600, 900));
        assert!(matches_dimensions(ArtworkKind::Grid, 342, 482));
        assert!(!matches_dimensions(ArtworkKind::Grid, 920, 430));
        assert!(!matches_dimensions(ArtworkKind::Grid, 512, 512)); // square grid
        // Hero banners are far wider than horizontal covers.
        assert!(matches_dimensions(ArtworkKind::Hero, 1920, 620));
        assert!(matches_dimensions(ArtworkKind::Hero, 3840, 1240));
        assert!(!matches_dimensions(ArtworkKind::Hero, 920, 430));
        // Logos/icons have no shape rule; degenerate sizes never pass.
        assert!(matches_dimensions(ArtworkKind::Logo, 800, 200));
        assert!(!matches_dimensions(ArtworkKind::Wide, 920, 0));
    }

    #[test]
    fn only_steamgriddb_hosts_are_allowed() {
        assert!(is_sgdb_url("https://cdn2.steamgriddb.com/file/x.png"));
        assert!(is_sgdb_url("https://steamgriddb.com/api/v2"));
        assert!(!is_sgdb_url("https://evil.example.com/x.png"));
        assert!(!is_sgdb_url("http://steamgriddb.com.evil.example/x.png"));
        assert!(!is_sgdb_url("not a url"));
    }
}
