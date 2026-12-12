//! News fetching, caching and background refresh.
//!
//! Steam games use ISteamNews; everything else uses Google News RSS. Requests
//! are spaced at least one second apart and at most two run at once, so a
//! large library never floods either service.

use std::collections::hash_map::DefaultHasher;
use std::collections::HashSet;
use std::hash::{Hash, Hasher};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde::Deserialize;
use serde_json::json;
use tauri::{AppHandle, Emitter};
use tokio::sync::Semaphore;

use crate::db::games::now_secs;
use crate::db::{SharedDb, news as news_queries};
use crate::error::{AppError, AppResult};
use crate::models::NewsItem;
use crate::services::news_clean::{clean_markup, extract_image, truncate_words};
use crate::services::process_watch::SessionManager;

const SUMMARY_LIMIT: usize = 280;
const MAX_CONCURRENT_REQUESTS: usize = 2;
const REQUEST_SPACING: Duration = Duration::from_secs(1);
const STARTUP_STALE_SECS: i64 = 6 * 3600;
/// A Game Page refreshes its news when older than this.
pub const PAGE_STALE_SECS: i64 = 3600;

#[derive(Clone)]
pub struct NewsContext {
    pub app: AppHandle,
    pub db: SharedDb,
    pub http: reqwest::Client,
}

impl NewsContext {
    fn emit(&self, event: &str, payload: serde_json::Value) {
        if let Err(error) = self.app.emit(event, payload) {
            tracing::warn!(%error, event, "could not emit event");
        }
    }
}

#[derive(Debug, Clone)]
pub struct RawNews {
    pub id: String,
    pub title: String,
    pub url: String,
    pub author: Option<String>,
    pub source_label: Option<String>,
    pub is_official: bool,
    pub summary: Option<String>,
    pub image_url: Option<String>,
    pub published_at: i64,
}

fn stable_hash(link: &str) -> String {
    let mut hasher = DefaultHasher::new();
    link.hash(&mut hasher);
    format!("{:016x}", hasher.finish())
}

#[derive(Deserialize)]
struct SteamNewsResponse {
    appnews: SteamAppNews,
}

#[derive(Deserialize)]
struct SteamAppNews {
    #[serde(default)]
    newsitems: Vec<SteamNewsRaw>,
}

#[derive(Deserialize)]
struct SteamNewsRaw {
    gid: String,
    #[serde(default)]
    title: String,
    #[serde(default)]
    url: String,
    #[serde(default)]
    author: String,
    #[serde(default)]
    contents: String,
    #[serde(default)]
    feedlabel: String,
    #[serde(default)]
    date: i64,
    #[serde(default)]
    feedname: String,
}

pub async fn fetch_steam(http: &reqwest::Client, app_id: i64) -> AppResult<Vec<RawNews>> {
    let response = http
        .get(crate::services::steam::news_url(app_id, 10, 300))
        .send()
        .await
        .map_err(|error| AppError::network(format!("Steam news is unreachable: {error}")))?;
    if !response.status().is_success() {
        return Err(AppError::network(format!(
            "Steam news returned HTTP {}",
            response.status()
        )));
    }
    let parsed: SteamNewsResponse = response
        .json()
        .await
        .map_err(|error| AppError::network(format!("Unexpected Steam news response: {error}")))?;

    Ok(parsed
        .appnews
        .newsitems
        .into_iter()
        .filter(|item| !item.gid.is_empty() && !item.title.is_empty())
        .map(|item| {
            let official = item.feedname == "steam_community_announcements";
            RawNews {
                id: item.gid,
                title: clean_markup(&item.title),
                url: item.url,
                author: (!item.author.trim().is_empty()).then_some(item.author),
                source_label: Some(if official || item.feedlabel.is_empty() {
                    "Steam".to_string()
                } else {
                    item.feedlabel
                }),
                is_official: official,
                summary: Some(truncate_words(&clean_markup(&item.contents), SUMMARY_LIMIT)),
                image_url: extract_image(&item.contents),
                published_at: item.date,
            }
        })
        .collect())
}

pub fn google_news_query(title: &str) -> String {
    format!("\"{title}\" game")
}

pub async fn fetch_google(http: &reqwest::Client, title: &str) -> AppResult<Vec<RawNews>> {
    let response = http
        .get("https://news.google.com/rss/search")
        .query(&[
            ("q", google_news_query(title)),
            ("hl", "en-US".to_string()),
            ("gl", "US".to_string()),
            ("ceid", "US:en".to_string()),
        ])
        .send()
        .await
        .map_err(|error| AppError::network(format!("Google News is unreachable: {error}")))?;
    if !response.status().is_success() {
        return Err(AppError::network(format!(
            "Google News returned HTTP {}",
            response.status()
        )));
    }
    let body = response
        .text()
        .await
        .map_err(|error| AppError::network(format!("Could not read Google News: {error}")))?;
    parse_google_rss(&body)
}

pub fn parse_google_rss(xml: &str) -> AppResult<Vec<RawNews>> {
    let channel = rss::Channel::read_from(xml.as_bytes())
        .map_err(|error| AppError::network(format!("Unexpected Google News feed: {error}")))?;

    Ok(channel
        .items
        .into_iter()
        .filter_map(|item| {
            let link = item.link?;
            let description = item.description.unwrap_or_default();
            let title = item
                .title
                .map(|title| clean_markup(&title))
                .filter(|title| !title.is_empty())?;
            let published_at = item
                .pub_date
                .as_deref()
                .and_then(|date| chrono::DateTime::parse_from_rfc2822(date).ok())
                .map(|date| date.timestamp())
                .unwrap_or_else(now_secs);
            Some(RawNews {
                id: stable_hash(&link),
                title,
                url: link,
                author: None,
                source_label: item
                    .source
                    .and_then(|source| source.title().map(str::to_string)),
                is_official: false,
                summary: Some(truncate_words(&clean_markup(&description), SUMMARY_LIMIT)),
                image_url: extract_image(&description),
                published_at,
            })
        })
        .collect())
}

fn to_items(game_id: &str, fetched_at: i64, raw: Vec<RawNews>) -> Vec<NewsItem> {
    raw.into_iter()
        .map(|item| NewsItem {
            id: item.id,
            game_id: game_id.to_string(),
            title: item.title,
            url: item.url,
            author: item.author,
            source_label: item.source_label,
            is_official: item.is_official,
            summary: item.summary,
            image_url: item.image_url,
            published_at: item.published_at,
            fetched_at,
            read: false,
        })
        .collect()
}

/// Serialises HTTP requests: two at a time, one second apart.
pub struct NewsQueue {
    semaphore: Arc<Semaphore>,
    inflight: Arc<Mutex<HashSet<String>>>,
    last_request: Arc<tokio::sync::Mutex<Option<Instant>>>,
}

impl Default for NewsQueue {
    fn default() -> Self {
        Self::new()
    }
}

impl NewsQueue {
    pub fn new() -> Self {
        Self {
            semaphore: Arc::new(Semaphore::new(MAX_CONCURRENT_REQUESTS)),
            inflight: Arc::new(Mutex::new(HashSet::new())),
            last_request: Arc::new(tokio::sync::Mutex::new(None)),
        }
    }

    pub fn enqueue(&self, ctx: NewsContext, game_id: String, title: String, app_id: Option<i64>, source: String) -> bool {
        let Ok(mut inflight) = self.inflight.lock() else {
            return false;
        };
        if !inflight.insert(game_id.clone()) {
            return false;
        }
        drop(inflight);

        let semaphore = self.semaphore.clone();
        let inflight = self.inflight.clone();
        let pace = self.last_request.clone();
        tauri::async_runtime::spawn(async move {
            let permit = semaphore.acquire().await;
            {
                let mut last = pace.lock().await;
                if let Some(previous) = *last {
                    let elapsed = previous.elapsed();
                    if elapsed < REQUEST_SPACING {
                        tokio::time::sleep(REQUEST_SPACING - elapsed).await;
                    }
                }
                *last = Some(Instant::now());
            }

            let fetched = if source == "steam" {
                match app_id {
                    Some(app_id) => fetch_steam(&ctx.http, app_id).await,
                    None => fetch_google(&ctx.http, &title).await,
                }
            } else {
                fetch_google(&ctx.http, &title).await
            };

            let fetched_at = now_secs();
            let status = match fetched {
                Ok(raw) => {
                    let items = to_items(&game_id, fetched_at, raw);
                    let empty = items.is_empty();
                    if let Ok(db) = ctx.db.lock() {
                        let _ = news_queries::upsert_items(&db.conn, &items);
                        let _ = news_queries::prune(&db.conn, &game_id);
                        let _ = news_queries::log_fetch(
                            &db.conn,
                            &game_id,
                            fetched_at,
                            if empty { "empty" } else { "ok" },
                        );
                    }
                    if empty { "empty" } else { "ok" }
                }
                Err(error) => {
                    tracing::warn!(%error, game_id, "news refresh failed");
                    if let Ok(db) = ctx.db.lock() {
                        let _ = news_queries::log_fetch(&db.conn, &game_id, fetched_at, "error");
                    }
                    "error"
                }
            };

            if let Ok(mut set) = inflight.lock() {
                set.remove(&game_id);
            }
            drop(permit);
            if status != "error" {
                ctx.emit("news-updated", json!({ "gameId": game_id }));
            }
        });
        true
    }
}

/// Enqueue every game whose news is older than `older_than` seconds.
pub fn enqueue_stale(ctx: &NewsContext, queue: &NewsQueue, older_than: i64) -> u32 {
    let games = match ctx.db.lock() {
        Ok(db) => news_queries::games_needing_refresh(&db.conn, now_secs() - older_than)
            .unwrap_or_default(),
        Err(_) => return 0,
    };
    games
        .into_iter()
        .filter(|(game_id, title, app_id, source)| {
            queue.enqueue(
                ctx.clone(),
                game_id.clone(),
                title.clone(),
                *app_id,
                source.clone().unwrap_or_else(|| "steam".into()),
            )
        })
        .count() as u32
}

pub fn game_is_stale(ctx: &NewsContext, game_id: &str, older_than: i64) -> bool {
    let Ok(db) = ctx.db.lock() else {
        return false;
    };
    match news_queries::last_fetched(&db.conn, Some(game_id)) {
        Ok(Some(last)) => now_secs() - last > older_than,
        _ => true,
    }
}

/// Startup refresh, then every six hours, paused while a game runs.
fn news_settings(ctx: &NewsContext) -> (bool, i64) {
    let settings = ctx
        .db
        .lock()
        .ok()
        .and_then(|db| crate::db::settings::all(&db.conn).ok())
        .unwrap_or_default();
    let enabled = settings
        .get("newsEnabled")
        .and_then(|value| value.as_bool())
        .unwrap_or(true);
    let minutes = settings
        .get("newsRefreshMinutes")
        .and_then(|value| value.as_i64())
        .unwrap_or(360)
        .clamp(15, 24 * 60);
    (enabled, minutes)
}

pub fn spawn_scheduler(
    ctx: NewsContext,
    sessions: Arc<SessionManager>,
    queue: Arc<NewsQueue>,
) {
    tauri::async_runtime::spawn(async move {
        // Let the window become interactive before touching the network.
        tokio::time::sleep(Duration::from_secs(10)).await;
        if news_settings(&ctx).0 {
            enqueue_stale(&ctx, &queue, STARTUP_STALE_SECS);
        }

        loop {
            let (enabled, minutes) = news_settings(&ctx);
            tokio::time::sleep(Duration::from_secs((minutes * 60) as u64)).await;
            if !enabled {
                continue;
            }
            // Pause while a game runs so Stash never competes with it.
            while !sessions.running().is_empty() {
                tokio::time::sleep(Duration::from_secs(10 * 60)).await;
            }
            enqueue_stale(&ctx, &queue, STARTUP_STALE_SECS);
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    const FEED: &str = r#"<?xml version="1.0"?>
<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/">
<channel><title>"Hades" game - Google News</title>
<item>
 <title>Hades II gets a new update - Example Site</title>
 <link>https://news.google.com/rss/articles/abc?oc=5</link>
 <guid isPermaLink="false">abc</guid>
 <pubDate>Wed, 02 Dec 2026 12:36:00 GMT</pubDate>
 <description>&lt;a href="x"&gt;Hades II gets a new update&lt;/a&gt;&amp;nbsp;&lt;font&gt;Example Site&lt;/font&gt;</description>
 <source url="https://example.com">Example Site</source>
</item>
</channel></rss>"#;

    #[test]
    fn parses_google_news_rss() {
        let items = parse_google_rss(FEED).expect("feed must parse");
        assert_eq!(items.len(), 1);
        let item = &items[0];
        assert_eq!(item.title, "Hades II gets a new update - Example Site");
        assert_eq!(item.source_label.as_deref(), Some("Example Site"));
        assert!(!item.is_official);
        assert_eq!(item.id, stable_hash("https://news.google.com/rss/articles/abc?oc=5"));
        assert!(item.published_at > 1_700_000_000);
    }

    #[test]
    fn ids_are_stable_for_the_same_link() {
        assert_eq!(stable_hash("https://a"), stable_hash("https://a"));
        assert_ne!(stable_hash("https://a"), stable_hash("https://b"));
    }

    #[test]
    fn google_query_quotes_the_title() {
        assert_eq!(google_news_query("Hades"), r#""Hades" game"#);
    }
}
