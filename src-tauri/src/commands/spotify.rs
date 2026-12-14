//! Spotify Now Playing + remote control (Connect) integration.
//!
//! Login uses Authorization Code with PKCE against a tiny loopback listener
//! on 127.0.0.1:8912 — the user registers that exact redirect URI in their
//! Spotify developer app. Tokens live in the settings table; the access
//! token is refreshed silently whenever it is near expiry. Playback itself
//! always happens on the user's Spotify devices (Premium required for
//! control); Stash only reads state and sends transport commands.

use std::io::{Read, Write};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use rusqlite::Connection;
use serde::Serialize;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use tauri::State;

use crate::db::games::now_secs;
use crate::error::{AppError, AppResult};
use crate::AppState;

const REDIRECT_URI: &str = "http://127.0.0.1:8912/callback";
const SCOPES: &str = "user-read-playback-state user-modify-playback-state user-read-currently-playing";
const AUTH_URL: &str = "https://accounts.spotify.com/authorize";
const TOKEN_URL: &str = "https://accounts.spotify.com/api/token";
const API_BASE: &str = "https://api.spotify.com/v1";

const KEY_CLIENT_ID: &str = "spotifyClientId";
const KEY_VERIFIER: &str = "spotifyCodeVerifier";
const KEY_ACCESS: &str = "spotifyAccessToken";
const KEY_REFRESH: &str = "spotifyRefreshToken";
const KEY_EXPIRES_AT: &str = "spotifyExpiresAt";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpotifyStatus {
    pub connected: bool,
    pub client_id: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NowPlaying {
    pub is_playing: bool,
    pub title: String,
    pub artists: Vec<String>,
    pub album_art: Option<String>,
    pub progress_ms: i64,
    pub duration_ms: i64,
    pub volume_percent: Option<i64>,
    pub device_name: Option<String>,
    pub device_type: Option<String>,
}

fn get_setting(conn: &Connection, key: &str) -> Option<Value> {
    conn.query_row("SELECT value FROM settings WHERE key = ?1", [key], |row| {
        row.get::<_, String>(0)
    })
    .ok()
    .and_then(|raw| serde_json::from_str(&raw).ok())
}

fn get_string(conn: &Connection, key: &str) -> Option<String> {
    get_setting(conn, key).and_then(|value| value.as_str().map(str::to_string))
}

fn set_settings(conn: &Connection, pairs: &[(&str, Value)]) -> AppResult<()> {
    for (key, value) in pairs {
        let encoded = serde_json::to_string(value)?;
        conn.execute(
            "INSERT INTO settings (key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            rusqlite::params![key, encoded],
        )?;
    }
    Ok(())
}

fn lock_db(state: &AppState) -> AppResult<std::sync::MutexGuard<'_, crate::db::Db>> {
    state
        .db
        .lock()
        .map_err(|_| AppError::internal("database lock is poisoned"))
}

fn client_id(state: &AppState) -> AppResult<String> {
    let db = lock_db(state)?;
    get_string(&db.conn, KEY_CLIENT_ID)
        .filter(|id| !id.is_empty())
        .ok_or_else(|| AppError::invalid("Add your Spotify Client ID in Settings first"))
}

#[tauri::command]
pub async fn spotify_status(state: State<'_, AppState>) -> AppResult<SpotifyStatus> {
    let db = lock_db(&state)?;
    Ok(SpotifyStatus {
        connected: get_string(&db.conn, KEY_REFRESH).is_some_and(|token| !token.is_empty()),
        client_id: get_string(&db.conn, KEY_CLIENT_ID).filter(|id| !id.is_empty()),
    })
}

#[tauri::command]
pub async fn spotify_set_client_id(state: State<'_, AppState>, client_id: String) -> AppResult<()> {
    let client_id = client_id.trim().to_string();
    if client_id.is_empty() {
        return Err(AppError::invalid("The Spotify Client ID is empty"));
    }
    let db = lock_db(&state)?;
    set_settings(&db.conn, &[(KEY_CLIENT_ID, Value::String(client_id))])
}

#[tauri::command]
pub async fn spotify_disconnect(state: State<'_, AppState>) -> AppResult<()> {
    let db = lock_db(&state)?;
    for key in [KEY_ACCESS, KEY_REFRESH, KEY_EXPIRES_AT, KEY_VERIFIER] {
        db.conn.execute("DELETE FROM settings WHERE key = ?1", [key])?;
    }
    Ok(())
}

/// Build the Spotify authorization URL (PKCE). The verifier is stashed in
/// settings for the token exchange in `spotify_finish_login`.
#[tauri::command]
pub async fn spotify_auth_url(state: State<'_, AppState>) -> AppResult<String> {
    let client_id = client_id(&state)?;
    // 32 random bytes from two UUIDs, base64url-encoded (PKCE verifier).
    let mut material = uuid::Uuid::new_v4().into_bytes().to_vec();
    material.extend_from_slice(&uuid::Uuid::new_v4().into_bytes());
    let verifier = URL_SAFE_NO_PAD.encode(&material);
    let digest = Sha256::digest(verifier.as_bytes());
    let challenge = URL_SAFE_NO_PAD.encode(digest);

    {
        let db = lock_db(&state)?;
        set_settings(&db.conn, &[(KEY_VERIFIER, Value::String(verifier))])?;
    }

    let mut url = reqwest::Url::parse(AUTH_URL)
        .map_err(|error| AppError::internal(format!("Bad Spotify URL: {error}")))?;
    url.query_pairs_mut()
        .append_pair("client_id", &client_id)
        .append_pair("response_type", "code")
        .append_pair("redirect_uri", REDIRECT_URI)
        .append_pair("scope", SCOPES)
        .append_pair("code_challenge_method", "S256")
        .append_pair("code_challenge", &challenge);
    Ok(url.to_string())
}

fn token_request(
    http: &reqwest::Client,
    form: &[(&str, &str)],
) -> reqwest::RequestBuilder {
    // reqwest is built without the `form` feature, so encode the body with
    // the URL crate's form serializer and send it as urlencoded text.
    let mut url = reqwest::Url::parse("http://127.0.0.1/")
        .expect("static URL must parse");
    {
        let mut query = url.query_pairs_mut();
        for (key, value) in form {
            query.append_pair(key, value);
        }
    }
    let body = url.query().unwrap_or("").to_string();
    http.post(TOKEN_URL)
        .header("Content-Type", "application/x-www-form-urlencoded")
        .body(body)
}

async fn exchange_tokens(
    http: &reqwest::Client,
    state: &AppState,
    form: Vec<(String, String)>,
) -> AppResult<()> {
    let pairs: Vec<(&str, &str)> = form.iter().map(|(k, v)| (k.as_str(), v.as_str())).collect();
    let response = token_request(http, &pairs)
        .send()
        .await
        .map_err(|error| AppError::network(format!("Spotify is unreachable: {error}")))?;
    if !response.status().is_success() {
        let detail = response.text().await.unwrap_or_default();
        return Err(AppError::invalid(format!(
            "Spotify login failed: {}",
            detail.chars().take(200).collect::<String>()
        )));
    }
    let body: Value = response
        .json()
        .await
        .map_err(|error| AppError::network(format!("Unexpected Spotify response: {error}")))?;
    let access = body
        .get("access_token")
        .and_then(Value::as_str)
        .ok_or_else(|| AppError::network("Spotify returned no access token"))?
        .to_string();
    let expires_in = body.get("expires_in").and_then(Value::as_i64).unwrap_or(3600);
    let mut pairs: Vec<(&str, Value)> = vec![
        (KEY_ACCESS, Value::String(access)),
        (KEY_EXPIRES_AT, json!(now_secs() + expires_in)),
    ];
    if let Some(refresh) = body.get("refresh_token").and_then(Value::as_str) {
        pairs.push((KEY_REFRESH, Value::String(refresh.to_string())));
    }
    let db = lock_db(state)?;
    set_settings(&db.conn, &pairs)
}

/// Wait for the browser to come back from Spotify on the loopback redirect,
/// then exchange the code for tokens. Blocks (on a blocking thread) until
/// the callback arrives or ~3 minutes pass.
#[tauri::command]
pub async fn spotify_finish_login(state: State<'_, AppState>) -> AppResult<()> {
    let client_id = client_id(&state)?;

    let code = tauri::async_runtime::spawn_blocking(move || -> AppResult<String> {
        let listener = std::net::TcpListener::bind("127.0.0.1:8912").map_err(|error| {
            AppError::internal(format!(
                "Could not start the Spotify login listener on port 8912: {error}"
            ))
        })?;
        listener
            .set_nonblocking(true)
            .map_err(|error| AppError::internal(format!("Spotify listener failed: {error}")))?;
        let deadline = Instant::now() + Duration::from_secs(180);
        loop {
            if Instant::now() > deadline {
                return Err(AppError::invalid(
                    "Spotify login timed out. Try Connect again.",
                ));
            }
            match listener.accept() {
                Ok((mut stream, _)) => {
                    let _ = stream.set_read_timeout(Some(Duration::from_secs(2)));
                    let mut buf = [0u8; 8192];
                    let read = stream.read(&mut buf).unwrap_or(0);
                    let request = String::from_utf8_lossy(&buf[..read]).into_owned();
                    let target = request
                        .split_whitespace()
                        .nth(1)
                        .unwrap_or("/")
                        .to_string();
                    let parsed = reqwest::Url::parse(&format!("http://127.0.0.1{target}"))
                        .ok()
                        .and_then(|url| {
                            url.query_pairs()
                                .find(|(key, _)| key == "code" || key == "error")
                                .map(|(key, value)| (key.into_owned(), value.into_owned()))
                        });
                    let _ = stream.write_all(
                        b"HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nConnection: close\r\n\r\nStash is connected to Spotify. You can close this tab and return to Stash.",
                    );
                    let _ = stream.flush();
                    return match parsed {
                        Some((key, value)) if key == "code" => Ok(value),
                        Some((_, value)) => {
                            Err(AppError::invalid(format!("Spotify login was cancelled ({value})")))
                        }
                        None => Err(AppError::invalid(
                            "Spotify did not return a login code. Try again.",
                        )),
                    };
                }
                Err(ref error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                    std::thread::sleep(Duration::from_millis(200));
                }
                Err(error) => return Err(AppError::internal(format!("Spotify listener failed: {error}"))),
            }
        }
    })
    .await
    .map_err(|error| AppError::internal(format!("Spotify login task failed: {error}")))??;

    let verifier = {
        let db = lock_db(&state)?;
        get_string(&db.conn, KEY_VERIFIER)
            .ok_or_else(|| AppError::invalid("Spotify login expired. Try Connect again."))?
    };
    exchange_tokens(
        &state.http,
        &state,
        vec![
            ("grant_type".into(), "authorization_code".into()),
            ("code".into(), code),
            ("redirect_uri".into(), REDIRECT_URI.into()),
            ("client_id".into(), client_id),
            ("code_verifier".into(), verifier),
        ],
    )
    .await
}

async fn ensure_access_token(state: &AppState) -> AppResult<String> {
    let (access, expires_at) = {
        let db = lock_db(state)?;
        (
            get_string(&db.conn, KEY_ACCESS),
            get_setting(&db.conn, KEY_EXPIRES_AT).and_then(|value| value.as_i64()),
        )
    };
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|dur| dur.as_secs() as i64)
        .unwrap_or(0);
    if let (Some(token), Some(expires)) = (access, expires_at) {
        if expires > now + 30 && !token.is_empty() {
            return Ok(token);
        }
    }
    let client_id = client_id(state)?;
    let refresh = {
        let db = lock_db(state)?;
        get_string(&db.conn, KEY_REFRESH)
            .ok_or_else(|| AppError::invalid("Connect Spotify in Settings first"))?
    };
    exchange_tokens(
        &state.http,
        state,
        vec![
            ("grant_type".into(), "refresh_token".into()),
            ("refresh_token".into(), refresh),
            ("client_id".into(), client_id),
        ],
    )
    .await?;
    let db = lock_db(state)?;
    get_string(&db.conn, KEY_ACCESS)
        .ok_or_else(|| AppError::network("Spotify returned no access token"))
}

async fn spotify_request(
    state: &AppState,
    method: &str,
    path: &str,
    body: Option<Value>,
) -> AppResult<Option<Value>> {
    let token = ensure_access_token(state).await?;
    let parsed_method: reqwest::Method = method
        .parse()
        .map_err(|_| AppError::internal("Bad HTTP method"))?;
    let mut request = state
        .http
        .request(parsed_method, format!("{API_BASE}{path}"))
        .bearer_auth(token);
    if let Some(body) = body {
        request = request.json(&body);
    }
    let response = request
        .send()
        .await
        .map_err(|error| AppError::network(format!("Spotify is unreachable: {error}")))?;
    let status = response.status();
    if status == reqwest::StatusCode::NO_CONTENT {
        return Ok(None);
    }
    if !status.is_success() {
        let detail = response.text().await.unwrap_or_default();
        return Err(match status.as_u16() {
            401 => AppError::invalid("Spotify session expired. Reconnect in Settings."),
            404 => AppError::invalid(
                "No active Spotify device. Open Spotify on your phone or PC, then try again.",
            ),
            403 => AppError::invalid(
                "Spotify refused playback control (a Premium account is required).",
            ),
            _ => AppError::network(format!(
                "Spotify returned HTTP {status}: {}",
                detail.chars().take(160).collect::<String>()
            )),
        });
    }
    let value: Value = response
        .json()
        .await
        .map_err(|error| AppError::network(format!("Unexpected Spotify response: {error}")))?;
    Ok(Some(value))
}

fn largest_image(images: Option<&Vec<Value>>) -> Option<String> {
    images.and_then(|list| {
        list.iter()
            .max_by_key(|image| image.get("width").and_then(Value::as_i64).unwrap_or(0))
            .and_then(|image| image.get("url"))
            .and_then(Value::as_str)
            .map(str::to_string)
    })
}

#[tauri::command]
pub async fn spotify_now_playing(state: State<'_, AppState>) -> AppResult<Option<NowPlaying>> {
    let Some(body) = spotify_request(&state, "GET", "/me/player/currently-playing", None).await?
    else {
        return Ok(None);
    };
    let Some(item) = body.get("item") else {
        return Ok(None);
    };
    let is_playing = body.get("is_playing").and_then(Value::as_bool).unwrap_or(false);
    let progress_ms = body.get("progress_ms").and_then(Value::as_i64).unwrap_or(0);
    let duration_ms = item.get("duration_ms").and_then(Value::as_i64).unwrap_or(0);
    let title = item
        .get("name")
        .and_then(Value::as_str)
        .unwrap_or("Unknown track")
        .to_string();
    let artists: Vec<String> = item
        .get("artists")
        .and_then(Value::as_array)
        .map(|list| {
            list.iter()
                .filter_map(|artist| artist.get("name").and_then(Value::as_str).map(str::to_string))
                .collect()
        })
        .unwrap_or_default();
    let album_art = largest_image(
        item.get("album")
            .and_then(|album| album.get("images"))
            .and_then(Value::as_array)
            .or_else(|| item.get("images").and_then(Value::as_array)),
    );
    let device = body.get("device");
    Ok(Some(NowPlaying {
        is_playing,
        title,
        artists,
        album_art,
        progress_ms,
        duration_ms,
        volume_percent: device.and_then(|dev| dev.get("volume_percent")).and_then(Value::as_i64),
        device_name: device
            .and_then(|dev| dev.get("name"))
            .and_then(Value::as_str)
            .map(str::to_string),
        device_type: device
            .and_then(|dev| dev.get("type"))
            .and_then(Value::as_str)
            .map(str::to_string),
    }))
}

#[tauri::command]
pub async fn spotify_play(state: State<'_, AppState>) -> AppResult<()> {
    spotify_request(&state, "PUT", "/me/player/play", Some(json!({}))).await?;
    Ok(())
}

#[tauri::command]
pub async fn spotify_pause(state: State<'_, AppState>) -> AppResult<()> {
    spotify_request(&state, "PUT", "/me/player/pause", None).await?;
    Ok(())
}

#[tauri::command]
pub async fn spotify_next(state: State<'_, AppState>) -> AppResult<()> {
    spotify_request(&state, "POST", "/me/player/next", None).await?;
    Ok(())
}

#[tauri::command]
pub async fn spotify_previous(state: State<'_, AppState>) -> AppResult<()> {
    spotify_request(&state, "POST", "/me/player/previous", None).await?;
    Ok(())
}

#[tauri::command]
pub async fn spotify_set_volume(state: State<'_, AppState>, percent: i64) -> AppResult<()> {
    let percent = percent.clamp(0, 100);
    spotify_request(
        &state,
        "PUT",
        &format!("/me/player/volume?volume_percent={percent}"),
        None,
    )
    .await?;
    Ok(())
}
