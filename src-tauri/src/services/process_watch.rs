//! Playtime tracking.
//!
//! A session is a `play_sessions` row plus a tokio task that polls the process
//! list every 3 seconds. The pure state machine (`TrackState`) decides when to
//! heartbeat and when to end; the async runner only performs I/O. Keeping the
//! decisions pure makes the tricky rules (startup grace, two-poll end, sleep
//! gap) unit-testable.

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use serde_json::json;
use tauri::{AppHandle, Emitter, Manager};

use crate::db::games::now_secs;
use crate::db::playtime as session_queries;
use crate::db::settings as setting_queries;
use crate::db::Db;
use crate::services::process;

pub const POLL_SECS: i64 = 3;
const HEARTBEAT_SECS: i64 = 30;
/// A gap between two polls this large means the PC slept or hibernated.
const SLEEP_GAP_SECS: i64 = 5 * 60;
/// Launchers (EA app, Ubisoft Connect, …) can take a while to start the game.
const STARTUP_GRACE_SECS: i64 = 60;
const MISSING_POLLS_TO_END: u32 = 2;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EndKind {
    /// Normal end with the session's duration in seconds.
    Normal(i64),
    /// The tracked process never appeared; discard the session.
    StartupTimeout,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct PollOutcome {
    pub heartbeat: Option<i64>,
    pub end: Option<EndKind>,
    /// The PC slept since the last poll: end the old session at its last
    /// heartbeat and start a fresh one if the game is still running.
    pub sleep_split: bool,
}

/// Pure per-session decision state.
#[derive(Debug, Clone)]
pub struct TrackState {
    pub started_wall: i64,
    pub last_heartbeat_wall: i64,
    pub last_poll_wall: i64,
    pub saw_process: bool,
    pub missing_polls: u32,
}

impl TrackState {
    pub fn new(started_wall: i64) -> Self {
        Self {
            started_wall,
            last_heartbeat_wall: started_wall,
            last_poll_wall: started_wall,
            saw_process: false,
            missing_polls: 0,
        }
    }

    /// Continue a session recovered from the database after a crash.
    pub fn resume(started_wall: i64, last_heartbeat_wall: i64, now: i64) -> Self {
        Self {
            started_wall,
            last_heartbeat_wall,
            last_poll_wall: now,
            saw_process: true,
            missing_polls: 0,
        }
    }

    pub fn on_poll(&mut self, now: i64, running: bool) -> PollOutcome {
        if now - self.last_poll_wall > SLEEP_GAP_SECS {
            self.last_poll_wall = now;
            return PollOutcome {
                sleep_split: true,
                ..PollOutcome::default()
            };
        }
        self.last_poll_wall = now;

        if running {
            self.saw_process = true;
            self.missing_polls = 0;
            if now - self.last_heartbeat_wall >= HEARTBEAT_SECS {
                self.last_heartbeat_wall = now;
                return PollOutcome {
                    heartbeat: Some(now),
                    ..PollOutcome::default()
                };
            }
            return PollOutcome::default();
        }

        if !self.saw_process {
            if now - self.started_wall >= STARTUP_GRACE_SECS {
                return PollOutcome {
                    end: Some(EndKind::StartupTimeout),
                    ..PollOutcome::default()
                };
            }
            return PollOutcome::default();
        }

        // Two missing polls in a row end the session, so quick restarts and
        // updaters do not split one play session into several.
        self.missing_polls += 1;
        if self.missing_polls >= MISSING_POLLS_TO_END {
            PollOutcome {
                end: Some(EndKind::Normal(now - self.started_wall)),
                ..PollOutcome::default()
            }
        } else {
            PollOutcome::default()
        }
    }
}

struct ActiveSession {
    stop: Arc<AtomicBool>,
    root_pid: Option<u32>,
    track_process: Option<String>,
}

/// All running sessions, keyed by game id. Several games can run at once.
#[derive(Default)]
pub struct SessionManager {
    active: Mutex<HashMap<String, ActiveSession>>,
}

impl SessionManager {
    pub fn running(&self) -> Vec<String> {
        self.active
            .lock()
            .map(|map| map.keys().cloned().collect())
            .unwrap_or_default()
    }

    pub fn is_running(&self, game_id: &str) -> bool {
        self.active
            .lock()
            .map(|map| map.contains_key(game_id))
            .unwrap_or(false)
    }

    fn add(&self, game_id: &str, stop: Arc<AtomicBool>, root_pid: Option<u32>, track: Option<String>) {
        if let Ok(mut map) = self.active.lock() {
            map.insert(
                game_id.to_string(),
                ActiveSession {
                    stop,
                    root_pid,
                    track_process: track,
                },
            );
        }
    }

    pub fn remove(&self, game_id: &str) {
        if let Ok(mut map) = self.active.lock() {
            map.remove(game_id);
        }
    }

    fn session_details(
        &self,
        game_id: &str,
    ) -> Option<(Arc<AtomicBool>, Option<u32>, Option<String>)> {
        self.active.lock().ok().and_then(|map| {
            map.get(game_id).map(|session| {
                (
                    session.stop.clone(),
                    session.root_pid,
                    session.track_process.clone(),
                )
            })
        })
    }

    /// Ask the watcher to end and kill the tracked processes. Returns false
    /// when no session is active for this game.
    pub fn force_quit(&self, game_id: &str) -> bool {
        match self.session_details(game_id) {
            Some((stop, root_pid, track)) => {
                stop.store(true, Ordering::SeqCst);
                process::kill_matching(root_pid, track.as_deref());
                true
            }
            None => false,
        }
    }

    /// Close the game gracefully: post `WM_CLOSE` to its windows so it can
    /// save unsaved progress before exiting. The watcher ends the session
    /// when the process actually exits (a save prompt therefore stays up
    /// instead of being killed). With no window to ask, fall back to the
    /// force-quit kill. Returns false when no session is active.
    pub fn close_game(&self, game_id: &str) -> bool {
        match self.session_details(game_id) {
            Some((stop, root_pid, track)) => {
                if process::close_matching(root_pid, track.as_deref()) == 0 {
                    stop.store(true, Ordering::SeqCst);
                    process::kill_matching(root_pid, track.as_deref());
                }
                true
            }
            None => false,
        }
    }
}

pub struct SessionSpec {
    pub game_id: String,
    pub session_id: i64,
    pub track_process: Option<String>,
    pub pid: Option<u32>,
    pub started_wall: i64,
    pub last_heartbeat_wall: i64,
    pub launched_by: String,
    pub resumed: bool,
}

type SharedDb = Arc<Mutex<Db>>;
type SharedManager = Arc<SessionManager>;

/// True when any remembered PID is still alive under the name it was first
/// seen with. Remembering (rather than re-walking the root's descendants
/// each poll) is what keeps a session alive after a short-lived launcher
/// stub exits: the real game it spawned is orphaned then, invisible to a
/// fresh descendant walk, but was recorded while the stub was still alive.
/// The name check stops a recycled PID from resurrecting the session.
fn any_known_alive<F: Fn(u32) -> Option<String>>(
    known: &HashMap<u32, String>,
    name_of: F,
) -> bool {
    known.iter().any(|(pid, name)| {
        name_of(*pid).is_some_and(|current| name.is_empty() || current.eq_ignore_ascii_case(name))
    })
}

fn is_running(
    system: &sysinfo::System,
    track_process: Option<&str>,
    known_pids: &HashMap<u32, String>,
) -> bool {
    let by_name = track_process.is_some_and(|name| process::name_exists(system, name));
    let by_pid = any_known_alive(known_pids, |pid| {
        system
            .process(sysinfo::Pid::from_u32(pid))
            .map(|p| p.name().to_string_lossy().into_owned())
    });
    by_name || by_pid
}

/// Fold the root's current descendants into the remembered PID set, dropping
/// PIDs that died (or were recycled under a different name) since last poll.
fn adopt_descendants(
    system: &sysinfo::System,
    root_pid: Option<u32>,
    known: &mut HashMap<u32, String>,
) {
    if let Some(root) = root_pid {
        for pid in process::pid_with_descendants(system, root) {
            if let Some(p) = system.process(sysinfo::Pid::from_u32(pid)) {
                known
                    .entry(pid)
                    .or_insert_with(|| p.name().to_string_lossy().into_owned());
            }
        }
    }
    known.retain(|pid, name| {
        let Some(p) = system.process(sysinfo::Pid::from_u32(*pid)) else {
            return false;
        };
        let current = p.name().to_string_lossy();
        if name.is_empty() {
            *name = current.into_owned();
            true
        } else {
            current.eq_ignore_ascii_case(name)
        }
    });
}

/// Why a session is being finalised.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum FinalizeMode {
    /// The session is over: unregister it and maybe restore the window.
    End { restore_window: bool },
    /// The PC slept: save the old session but keep watching under the same
    /// game entry, and never touch the window.
    SleepSplit,
}

/// Finalise a session: persist it, emit `game-stopped`, update the manager and
/// restore the window when the last Stash-launched game closes.
#[allow(clippy::too_many_arguments)]
fn finalize(
    app: &AppHandle,
    db: &SharedDb,
    manager: &SharedManager,
    game_id: &str,
    session_id: i64,
    ended_at: i64,
    duration: i64,
    mode: FinalizeMode,
) -> bool {
    let kept = (|| {
        let db = db.lock().ok()?;
        session_queries::finish(&db.conn, session_id, game_id, ended_at, duration).ok()
    })()
    .unwrap_or(false);

    if kept {
        let _ = app.emit(
            "game-stopped",
            json!({ "gameId": game_id, "durationSecs": duration }),
        );
    }

    let FinalizeMode::End { restore_window } = mode else {
        return kept;
    };
    manager.remove(game_id);
    // Stash Input: the game session is over, so release every key, remove
    // the hooks and unplug the virtual pad. SleepSplit never reaches here.
    if let Some(input) = app.try_state::<Arc<crate::services::input::InputManager>>() {
        input.stop_game(game_id);
    }
    // Recent games in the tray menu changed.
    crate::services::tray::rebuild(app);

    if !restore_window || !manager.running().is_empty() {
        return kept;
    }

    // Restore the window when the last game closes, if enabled.
    let restore = db
        .lock()
        .ok()
        .and_then(|db| setting_queries::all(&db.conn).ok())
        .and_then(|settings| settings.get("restoreOnGameClose").cloned())
        .and_then(|value| value.as_bool())
        .unwrap_or(true);
    if restore && let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
    kept
}

fn start_new_session(
    db: &SharedDb,
    game_id: &str,
    started_at: i64,
    launched_by: &str,
) -> Option<i64> {
    let db = db.lock().ok()?;
    crate::db::games::create_session(&db.conn, game_id, started_at, launched_by).ok()
}

pub fn spawn_session(app: AppHandle, db: SharedDb, manager: SharedManager, spec: SessionSpec) {
    let stop = Arc::new(AtomicBool::new(false));
    manager.add(
        &spec.game_id,
        stop.clone(),
        spec.pid,
        spec.track_process.clone(),
    );
    tauri::async_runtime::spawn(async move {
        run_session(app, db, manager, spec, stop).await;
    });
}

async fn run_session(
    app: AppHandle,
    db: SharedDb,
    manager: SharedManager,
    mut spec: SessionSpec,
    stop: Arc<AtomicBool>,
) {
    let mut state = if spec.resumed {
        // A recovered session already knows the game was running.
        TrackState::resume(spec.started_wall, spec.last_heartbeat_wall, now_secs())
    } else {
        TrackState::new(spec.started_wall)
    };
    let root_pid = spec.pid;
    // PIDs seen under the launched root, remembered across polls so a game
    // spawned by a short-lived launcher stub (Fortnite's boot helper and
    // similar) stays tracked after the stub exits and orphans it.
    let mut known_pids: HashMap<u32, String> = HashMap::new();

    loop {
        tokio::time::sleep(std::time::Duration::from_secs(POLL_SECS as u64)).await;
        let now = now_secs();

        if stop.load(Ordering::SeqCst) {
            // Force quit: the processes were killed, so close right away.
            finalize(
                &app,
                &db,
                &manager,
                &spec.game_id,
                spec.session_id,
                now,
                now - spec.started_wall,
                FinalizeMode::End {
                    restore_window: spec.launched_by == "stash",
                },
            );
            return;
        }

        let mut system = process::new_system();
        system.refresh_processes(sysinfo::ProcessesToUpdate::All, true);

        adopt_descendants(&system, root_pid, &mut known_pids);
        let running = is_running(&system, spec.track_process.as_deref(), &known_pids);
        let outcome = state.on_poll(now, running);

        if outcome.sleep_split {
            // The PC was asleep: end at the last heartbeat so sleep is never
            // counted, then continue with a fresh session if still running.
            // The window is not restored because the game is still running.
            finalize(
                &app,
                &db,
                &manager,
                &spec.game_id,
                spec.session_id,
                state.last_heartbeat_wall,
                (state.last_heartbeat_wall - state.started_wall).max(0),
                FinalizeMode::SleepSplit,
            );
            if !running {
                manager.remove(&spec.game_id);
                // Game died during sleep: this branch never finalizes as
                // End, so stop Stash Input here or hooks/pad leak.
                if let Some(input) = app.try_state::<Arc<crate::services::input::InputManager>>() {
                    input.stop_game(&spec.game_id);
                }
                return;
            }
            let Some(new_id) = start_new_session(&db, &spec.game_id, now, &spec.launched_by)
            else {
                manager.remove(&spec.game_id);
                if let Some(input) = app.try_state::<Arc<crate::services::input::InputManager>>() {
                    input.stop_game(&spec.game_id);
                }
                return;
            };
            spec.session_id = new_id;
            spec.started_wall = now;
            state = TrackState::new(now);
            state.saw_process = true;
            let _ = app.emit(
                "game-started",
                json!({ "gameId": spec.game_id, "sessionId": new_id, "startedAt": now }),
            );
            continue;
        }

        if let Some(heartbeat) = outcome.heartbeat
            && let Ok(db) = db.lock()
        {
            let _ = session_queries::heartbeat(&db.conn, spec.session_id, heartbeat);
        }

        match outcome.end {
            Some(EndKind::Normal(duration)) => {
                finalize(
                    &app,
                    &db,
                    &manager,
                    &spec.game_id,
                    spec.session_id,
                    now,
                    duration,
                    FinalizeMode::End {
                        restore_window: spec.launched_by == "stash",
                    },
                );
                return;
            }
            Some(EndKind::StartupTimeout) => {
                finalize(
                    &app,
                    &db,
                    &manager,
                    &spec.game_id,
                    spec.session_id,
                    now,
                    0,
                    FinalizeMode::End {
                        restore_window: spec.launched_by == "stash",
                    },
                );
                let _ = app.emit(
                    "toast",
                    json!({
                        "level": "info",
                        "message": "Stash couldn't find this game's process. Set Track process in Properties."
                    }),
                );
                return;
            }
            None => {}
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RepairAction {
    Resume,
    Finish { ended_at: i64, duration: i64 },
}

/// Decide what to do with a session left open by a crash or power loss.
pub fn repair_action(started_at: i64, last_heartbeat_at: i64, still_running: bool) -> RepairAction {
    if still_running {
        RepairAction::Resume
    } else {
        RepairAction::Finish {
            ended_at: last_heartbeat_at,
            duration: (last_heartbeat_at - started_at).max(0),
        }
    }
}

/// Repair sessions left open by a crash or power loss. If the tracked process
/// is still running the watcher resumes; otherwise the session ends at its
/// last heartbeat.
pub fn repair_on_startup(app: &AppHandle, db: &SharedDb, manager: &SharedManager) {
    let sessions = match db.lock() {
        Ok(db) => session_queries::active_sessions(&db.conn).unwrap_or_default(),
        Err(_) => return,
    };
    if sessions.is_empty() {
        return;
    }

    let mut system = process::new_system();
    system.refresh_processes(sysinfo::ProcessesToUpdate::All, true);

    for session in sessions {
        let game = match db.lock() {
            Ok(db) => crate::db::games::get(&db.conn, &session.game_id).ok(),
            Err(_) => None,
        };
        let Some(game) = game else { continue };
        let track = game.track_process.clone();
        let still_running = track
            .as_deref()
            .is_some_and(|name| process::name_exists(&system, name));

        match repair_action(
            session.started_at,
            session.last_heartbeat_at,
            still_running,
        ) {
            RepairAction::Resume => {
                let spec = SessionSpec {
                    game_id: session.game_id.clone(),
                    session_id: session.id,
                    track_process: track,
                    pid: None,
                    started_wall: session.started_at,
                    last_heartbeat_wall: session.last_heartbeat_at,
                    launched_by: "stash".into(),
                    resumed: true,
                };
                spawn_session(app.clone(), db.clone(), manager.clone(), spec);
            }
            RepairAction::Finish { ended_at, duration } => {
                if let Ok(db) = db.lock() {
                    let _ = session_queries::finish(
                        &db.conn,
                        session.id,
                        &session.game_id,
                        ended_at,
                        duration,
                    );
                }
            }
        }
    }
}

/// Restart Stash Input for games whose sessions repair_on_startup resumed.
/// Called from lib.rs setup AFTER the InputManager is managed (repair runs
/// earlier in setup and the manager does not exist yet there). A resumed
/// game had its virtual pad orphaned by the crashed Stash: start() replaces
/// it. Failures only warn; playtime is unaffected.
pub fn restart_input_for_resumed(app: &AppHandle, input: &Arc<crate::services::input::InputManager>) {
    let Some(state) = app.try_state::<crate::AppState>() else {
        return;
    };
    let games = match state.db.lock() {
        Ok(db) => crate::db::games::list(&db.conn).unwrap_or_default(),
        Err(_) => return,
    };
    let running = app.state::<Arc<SessionManager>>().running();
    for game in games {
        if !game.input_enabled || !running.contains(&game.id) {
            continue;
        }
        let mut names: std::collections::HashSet<String> = std::collections::HashSet::new();
        if let Some(track) = game.track_process.as_deref() {
            names.insert(track.to_lowercase());
        }
        if let Some(file) = game.exe_path.as_deref().and_then(|exe| std::path::Path::new(exe).file_name()) {
            names.insert(file.to_string_lossy().to_lowercase());
        }
        let profile =
            crate::services::input::profile::parse_or_default(game.input_profile.as_deref());
        if let Err(e) = input.start(&game.id, profile, names, false) {
            tracing::warn!(game = %game.title, %e, "Stash Input restart after crash recovery failed");
        }
    }
}

/// Optional background loop: when enabled, records games started outside
/// Stash. Checks every 15 seconds and does nothing while Stash tracks a game.
pub fn spawn_outside_tracker(app: AppHandle, db: SharedDb, manager: SharedManager) {
    tauri::async_runtime::spawn(async move {
        loop {
            tokio::time::sleep(std::time::Duration::from_secs(15)).await;

            let (enabled, games) = match db.lock() {
                Ok(db) => {
                    let enabled = setting_queries::all(&db.conn)
                        .ok()
                        .and_then(|settings| settings.get("trackOutsideLaunches").cloned())
                        .and_then(|value| value.as_bool())
                        .unwrap_or(false);
                    let games = crate::db::games::list(&db.conn).unwrap_or_default();
                    (enabled, games)
                }
                Err(_) => continue,
            };
            if !enabled || !manager.running().is_empty() {
                continue;
            }

            let mut system = process::new_system();
            system.refresh_processes(sysinfo::ProcessesToUpdate::All, true);

            for game in games {
                let Some(track) = game.track_process.clone() else {
                    continue;
                };
                if manager.is_running(&game.id) {
                    continue;
                }
                if !process::name_exists(&system, &track) {
                    continue;
                }
                let now = now_secs();
                let session_id = match db.lock() {
                    Ok(db) => crate::db::games::create_session(&db.conn, &game.id, now, "outside")
                        .ok(),
                    Err(_) => None,
                };
                let Some(session_id) = session_id else { continue };
                let _ = app.emit(
                    "game-started",
                    json!({ "gameId": game.id, "sessionId": session_id, "startedAt": now }),
                );
                spawn_session(
                    app.clone(),
                    db.clone(),
                    manager.clone(),
                    SessionSpec {
                        game_id: game.id,
                        session_id,
                        track_process: Some(track),
                        pid: None,
                        started_wall: now,
                        last_heartbeat_wall: now,
                        launched_by: "outside".into(),
                        resumed: false,
                    },
                );
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normal_session_ends_with_wall_clock_duration() {
        let mut state = TrackState::new(1_000);
        // First poll: process visible.
        assert_eq!(state.on_poll(1_003, true), PollOutcome::default());
        // Missing once: keep waiting so quick restarts do not split sessions.
        assert_eq!(state.on_poll(1_006, false), PollOutcome::default());
        let outcome = state.on_poll(1_009, false);
        assert_eq!(outcome.end, Some(EndKind::Normal(9)));
    }

    #[test]
    fn startup_grace_period_discards_a_launch_that_never_appears() {
        let mut state = TrackState::new(0);
        assert_eq!(state.on_poll(30, false).end, None);
        assert_eq!(state.on_poll(59, false).end, None);
        assert_eq!(state.on_poll(60, false).end, Some(EndKind::StartupTimeout));
    }

    #[test]
    fn sleep_gap_splits_the_session_at_the_last_heartbeat() {
        let mut state = TrackState::new(0);
        state.on_poll(3, true);
        state.on_poll(33, true); // heartbeat at 33
        assert_eq!(state.last_heartbeat_wall, 33);

        // 10 minutes later the PC wakes up.
        let outcome = state.on_poll(633, true);
        assert!(outcome.sleep_split);
        assert_eq!(
            state.last_heartbeat_wall - state.started_wall,
            33,
            "sleep time must not be counted"
        );
    }

    #[test]
    fn startup_repair_resumes_running_games_and_closes_the_rest() {
        assert_eq!(repair_action(100, 400, true), RepairAction::Resume);
        assert_eq!(
            repair_action(100, 400, false),
            RepairAction::Finish {
                ended_at: 400,
                duration: 300
            }
        );
        // A backwards clock must never produce a negative duration.
        assert_eq!(
            repair_action(400, 100, false),
            RepairAction::Finish {
                ended_at: 100,
                duration: 0
            }
        );
    }

    #[test]
    fn adopted_descendant_keeps_session_alive_after_launcher_exits() {
        // The real game was remembered under its launcher; the launcher PID
        // is gone (None) but the adopted child still runs under its name.
        let known: HashMap<u32, String> = HashMap::from([
            (10, "gamelaunchhelper.exe".to_string()),
            (11, "FortniteClient-Win64-Shipping.exe".to_string()),
            (12, "Brawlhalla.exe".to_string()),
        ]);
        let names = |pid: u32| match pid {
            11 => Some("FortniteClient-Win64-Shipping.exe".to_string()),
            12 => Some("Brawlhalla.exe".to_string()),
            _ => None,
        };
        assert!(any_known_alive(&known, names));

        // A recycled PID under a different name must not resurrect it.
        let reused = |pid: u32| match pid {
            11 => Some("unrelated.exe".to_string()),
            _ => None,
        };
        assert!(!any_known_alive(&known, reused));
        assert!(!any_known_alive(&HashMap::new(), names));
    }

    #[test]
    fn heartbeat_fires_every_thirty_seconds_while_running() {
        let mut state = TrackState::new(0);
        assert_eq!(state.on_poll(3, true).heartbeat, None);
        assert_eq!(state.on_poll(31, true).heartbeat, Some(31));
        assert_eq!(state.on_poll(34, true).heartbeat, None);
        assert_eq!(state.on_poll(62, true).heartbeat, Some(62));
    }
}
