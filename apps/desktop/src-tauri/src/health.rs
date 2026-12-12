//! Health check (C-09): app version, log folder writable, serial ports can be listed.

use serde::Serialize;
use std::path::Path;

#[derive(Debug, Serialize, Clone)]
pub struct Check {
    pub name: String,
    pub ok: bool,
    pub detail: String,
}

#[derive(Debug, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Health {
    pub status: String,
    pub version: String,
    pub run_id: String,
    pub checks: Vec<Check>,
}

pub fn check(log_dir: &Path, run_id: &str) -> Health {
    let checks = vec![check_log_dir(log_dir), check_serial()];
    let status = if checks.iter().all(|c| c.ok) {
        "ok"
    } else {
        "degraded"
    };
    Health {
        status: status.into(),
        version: env!("CARGO_PKG_VERSION").into(),
        run_id: run_id.into(),
        checks,
    }
}

fn check_log_dir(log_dir: &Path) -> Check {
    let probe = log_dir.join(".health-probe");
    let result = std::fs::create_dir_all(log_dir)
        .and_then(|_| std::fs::write(&probe, b"ok"))
        .and_then(|_| std::fs::remove_file(&probe));
    Check {
        name: "log_dir_writable".into(),
        ok: result.is_ok(),
        detail: match result {
            Ok(()) => "log folder is writable".into(),
            Err(e) => format!("cannot write log folder: {e}"),
        },
    }
}

fn check_serial() -> Check {
    match serialport::available_ports() {
        Ok(ports) => Check {
            name: "serial_enumeration".into(),
            ok: true,
            detail: format!("{} serial port(s) found", ports.len()),
        },
        Err(e) => Check {
            name: "serial_enumeration".into(),
            ok: false,
            detail: format!("cannot list serial ports: {e}"),
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn healthy_when_log_dir_is_writable() {
        let dir = tempfile::tempdir().unwrap();
        let h = check(dir.path(), "test");
        assert_eq!(h.version, env!("CARGO_PKG_VERSION"));
        let log = h
            .checks
            .iter()
            .find(|c| c.name == "log_dir_writable")
            .unwrap();
        assert!(log.ok, "{}", log.detail);
        assert!(h.checks.iter().any(|c| c.name == "serial_enumeration"));
    }

    #[test]
    fn serializes_camel_case_for_the_ui() {
        let dir = tempfile::tempdir().unwrap();
        let json = serde_json::to_value(check(dir.path(), "r1")).unwrap();
        assert_eq!(json["runId"], "r1");
        assert!(json["checks"].is_array());
    }
}
