//! Local cache/proxy for images referenced by news feeds.
//!
//! RSS and Steam news hotlinks are frequently blocked, so the webview never
//! loads them directly. The frontend asks for one of these URLs through a
//! Tauri command; only hosts on the allowlist below are fetched, with a MIME
//! and byte-size limit, and the bytes are stored under `$APPDATA/news-images`
//! where the asset protocol serves them. This mirrors the artwork cache in
//! `metadata_queue` without adding a network dependency to the webview.

use std::collections::hash_map::DefaultHasher;
use std::hash::{Hash, Hasher};
use std::path::{Path, PathBuf};

use reqwest::Client;
use reqwest::header::{CONTENT_TYPE, HeaderValue};

use crate::error::{AppError, AppResult};

/// Hard ceiling for a single cached image. A 16:9 feed thumbnail is normally
/// well under 500 kB; 5 MB leaves room for retina-sized Steam announcements.
pub const MAX_IMAGE_BYTES: u64 = 5 * 1024 * 1024;

/// Exact hosts used by Steam announcements and Google News thumbnails. No
/// wildcards and no redirects to other hosts are followed by the frontend:
/// the only remote fetch happens here.
const ALLOWED_HOSTS: &[&str] = &[
    "cdn.cloudflare.steamstatic.com",
    "clan.cloudflare.steamstatic.com",
    "community.cloudflare.steamstatic.com",
    "shared.cloudflare.steamstatic.com",
    "cdn.akamai.steamstatic.com",
    "steamcdn-a.akamaihd.net",
    "lh3.googleusercontent.com",
    "lh4.googleusercontent.com",
    "lh5.googleusercontent.com",
    "lh6.googleusercontent.com",
    "encrypted-tbn0.gstatic.com",
    "encrypted-tbn1.gstatic.com",
    "encrypted-tbn2.gstatic.com",
    "encrypted-tbn3.gstatic.com",
    "news.google.com",
];

const ALLOWED_MIMES: &[&str] = &["image/png", "image/jpeg", "image/webp"];

/// True only for an absolute http(s) URL on a known image host with no
/// userinfo. Used before any request is made.
pub fn is_allowed_image_url(url: &str) -> bool {
    let Ok(url) = reqwest::Url::parse(url) else {
        return false;
    };
    if !matches!(url.scheme(), "http" | "https") || !url.username().is_empty() {
        return false;
    }
    let Some(host) = url.host_str() else {
        return false;
    };
    let host = host.to_ascii_lowercase();
    ALLOWED_HOSTS.contains(&host.as_str())
}

/// Stable, filesystem-safe cache key for a URL. Two independently seeded
/// hashes make a collision vanishingly unlikely without adding a crate.
fn cache_key(url: &str) -> String {
    fn hash_with(seed: u8, url: &str) -> u64 {
        let mut hasher = DefaultHasher::new();
        seed.hash(&mut hasher);
        url.hash(&mut hasher);
        hasher.finish()
    }
    format!("{:016x}{:016x}", hash_with(1, url), hash_with(2, url))
}

fn extension(format: image::ImageFormat) -> Option<&'static str> {
    match format {
        image::ImageFormat::Png => Some("png"),
        image::ImageFormat::Jpeg => Some("jpg"),
        image::ImageFormat::WebP => Some("webp"),
        _ => None,
    }
}

fn mime_is_allowed(value: Option<&HeaderValue>) -> bool {
    value
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.split(';').next())
        .map(str::trim)
        .map(|mime| mime.to_ascii_lowercase())
        .is_some_and(|mime| ALLOWED_MIMES.contains(&mime.as_str()))
}

/// Fetch and cache one image, returning its local path. Repeated calls are
/// served from disk. Any disallowed host, wrong MIME or oversized/failed
/// download is an error; the UI then renders the item as a pure text card.
pub async fn cache_news_image(http: &Client, data_dir: &Path, url: &str) -> AppResult<PathBuf> {
    if !is_allowed_image_url(url) {
        return Err(AppError::invalid("News image host is not allowed"));
    }

    let folder = data_dir.join("news-images");
    let key = cache_key(url);

    // A previous cache hit may have a different extension, so look for any
    // non-temporary file with this key rather than guessing the extension.
    let prefix = format!("{key}.");
    let cached = std::fs::read_dir(&folder)
        .ok()
        .into_iter()
        .flat_map(|entries| entries.flatten())
        .map(|entry| entry.path())
        .find(|path| {
            let name = path
                .file_name()
                .and_then(|name| name.to_str())
                .unwrap_or("");
            name.starts_with(&prefix) && !name.ends_with(".tmp")
        });
    if let Some(path) = cached {
        return Ok(path);
    }

    let response = http
        .get(url)
        .send()
        .await
        .map_err(|error| AppError::network(format!("Could not fetch news image: {error}")))?;
    if !response.status().is_success() {
        return Err(AppError::network(format!(
            "News image returned HTTP {}",
            response.status()
        )));
    }
    if !mime_is_allowed(response.headers().get(CONTENT_TYPE)) {
        return Err(AppError::invalid("News image has an unsupported MIME type"));
    }
    if response
        .content_length()
        .is_some_and(|length| length > MAX_IMAGE_BYTES)
    {
        return Err(AppError::invalid("News image is too large"));
    }

    let bytes = response
        .bytes()
        .await
        .map_err(|error| AppError::network(format!("Could not read news image: {error}")))?;
    if bytes.is_empty() || bytes.len() as u64 > MAX_IMAGE_BYTES {
        return Err(AppError::invalid("News image has an invalid size"));
    }

    let format = image::guess_format(&bytes)
        .map_err(|_| AppError::invalid("News image is not a supported image"))?;
    let ext =
        extension(format).ok_or_else(|| AppError::invalid("News image is not a still image"))?;
    // Sniffing can be fooled; decoding confirms the bytes really are an image.
    image::load_from_memory(&bytes)
        .map_err(|error| AppError::invalid(format!("Could not decode news image: {error}")))?;

    std::fs::create_dir_all(&folder)?;
    let name = format!("{key}.{ext}");
    let final_path = folder.join(&name);
    let temp_path = folder.join(format!("{name}.tmp"));
    std::fs::write(&temp_path, &bytes)?;
    std::fs::rename(&temp_path, &final_path)?;
    Ok(final_path)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn allowlist_accepts_known_news_hosts() {
        assert!(is_allowed_image_url(
            "https://cdn.cloudflare.steamstatic.com/steam/apps/1/header.jpg"
        ));
        assert!(is_allowed_image_url(
            "https://lh3.googleusercontent.com/a/abc=w240-h135"
        ));
        assert!(is_allowed_image_url(
            "http://encrypted-tbn0.gstatic.com/images?q=tbn:abc"
        ));
    }

    #[test]
    fn allowlist_rejects_everything_else() {
        assert!(!is_allowed_image_url("https://example.com/tracker.png"));
        assert!(!is_allowed_image_url(
            "https://cdn.cloudflare.steamstatic.com.evil.test/x.png"
        ));
        assert!(!is_allowed_image_url("file:///C:/secret.png"));
        assert!(!is_allowed_image_url("not a url"));
        assert!(!is_allowed_image_url(
            "https://user@cdn.cloudflare.steamstatic.com/x.png"
        ));
    }

    #[test]
    fn cache_keys_are_stable_and_distinct() {
        assert_eq!(cache_key("https://a/x.png"), cache_key("https://a/x.png"));
        assert_ne!(cache_key("https://a/x.png"), cache_key("https://a/y.png"));
        assert!(
            cache_key("https://a/x.png")
                .chars()
                .all(|c| c.is_ascii_hexdigit())
        );
    }

    #[test]
    fn only_still_image_mimes_pass() {
        assert!(mime_is_allowed(Some(&HeaderValue::from_static(
            "image/png; charset=binary"
        ))));
        assert!(mime_is_allowed(Some(&HeaderValue::from_static(
            "IMAGE/JPEG"
        ))));
        assert!(!mime_is_allowed(Some(&HeaderValue::from_static(
            "image/gif"
        ))));
        assert!(!mime_is_allowed(Some(&HeaderValue::from_static(
            "text/html"
        ))));
        assert!(!mime_is_allowed(None));
    }
}
