//! Daily rotating logs, kept for seven days.

use std::fs;
use std::path::Path;
use std::time::{Duration, SystemTime};

use tracing::warn;

const KEEP_DAYS: u64 = 7;

fn prune_old_logs(dir: &Path) -> std::io::Result<()> {
    let cutoff = SystemTime::now() - Duration::from_secs(KEEP_DAYS * 24 * 60 * 60);
    for entry in fs::read_dir(dir)? {
        let entry = match entry {
            Ok(entry) => entry,
            Err(error) => {
                warn!(%error, "skipping unreadable log directory entry");
                continue;
            }
        };
        let path = entry.path();
        if path.extension().is_none_or(|ext| ext != "log") {
            continue;
        }
        if let Ok(metadata) = entry.metadata()
            && metadata.modified().is_ok_and(|modified| modified < cutoff)
            && let Err(error) = fs::remove_file(&path)
        {
            warn!(%error, ?path, "could not delete old log file");
        }
    }
    Ok(())
}

pub fn init(log_dir: &Path) -> std::io::Result<()> {
    fs::create_dir_all(log_dir)?;
    prune_old_logs(log_dir)?;

    let appender = tracing_appender::rolling::daily(log_dir, "stash.log");
    let (non_blocking, guard) = tracing_appender::non_blocking(appender);
    // The worker guard must outlive the process; the app is a single long-lived
    // instance so intentionally leak it rather than storing it in global state.
    std::mem::forget(guard);

    tracing_subscriber::fmt()
        .with_writer(non_blocking)
        .with_ansi(false)
        .with_max_level(tracing::Level::INFO)
        .init();

    Ok(())
}
