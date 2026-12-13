//! App folders. Mirrors Tauri's app_log_dir layout so the self-check (which runs without a
//! window) and the app write to the same place:
//! Windows: %LOCALAPPDATA%\com.altmachine.app\logs
//! Linux:   $XDG_DATA_HOME/com.altmachine.app/logs (default ~/.local/share/...)

use std::path::PathBuf;

pub const IDENTIFIER: &str = "com.altmachine.app";

pub fn log_dir() -> PathBuf {
    data_local_dir().join(IDENTIFIER).join("logs")
}

pub fn data_local_dir() -> PathBuf {
    if cfg!(windows) {
        if let Some(p) = std::env::var_os("LOCALAPPDATA") {
            return PathBuf::from(p);
        }
    } else if let Some(p) = std::env::var_os("XDG_DATA_HOME") {
        return PathBuf::from(p);
    } else if let Some(home) = std::env::var_os("HOME") {
        return PathBuf::from(home).join(".local").join("share");
    }
    std::env::temp_dir()
}
