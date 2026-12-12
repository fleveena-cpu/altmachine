//! Structured logging (C-09): JSON lines to a daily rolling file, with a run ID on every line.
//! Never log file contents, G-code bodies or personal data.

use std::path::Path;
use tracing_appender::non_blocking::WorkerGuard;
use tracing_subscriber::{EnvFilter, fmt, prelude::*};

pub fn run_id() -> String {
    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or_default();
    format!("{secs:x}-{:x}", std::process::id())
}

/// Initialise logging; keep the returned guard alive for the app's lifetime.
pub fn init(log_dir: &Path) -> Option<WorkerGuard> {
    std::fs::create_dir_all(log_dir).ok()?;
    let appender = tracing_appender::rolling::daily(log_dir, "altmachine.log");
    let (writer, guard) = tracing_appender::non_blocking(appender);
    let filter =
        EnvFilter::try_from_env("ALTMACHINE_LOG").unwrap_or_else(|_| EnvFilter::new("info"));
    tracing_subscriber::registry()
        .with(filter)
        .with(fmt::layer().json().with_writer(writer))
        .try_init()
        .ok()?;
    Some(guard)
}

/// Write a crash report next to the logs when the app panics.
pub fn install_panic_hook(log_dir: std::path::PathBuf, run_id: String) {
    let default = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        let report = format!(
            "{{\"runId\":\"{run_id}\",\"version\":\"{}\",\"panic\":{}}}\n",
            env!("CARGO_PKG_VERSION"),
            serde_json::Value::String(info.to_string())
        );
        let _ = std::fs::write(log_dir.join(format!("crash-{run_id}.json")), report);
        tracing::error!(target: "panic", message = %info, "panic");
        default(info);
    }));
}
