//! Machine link (C-08): serial and TCP transports, connection registry, file write, and the GRBL
//! streaming protocol. Open transports are held in Tauri managed state keyed by a connection id
//! so the streamer can reuse an open connection (D-11).

use std::collections::HashMap;
use std::sync::{Arc, Mutex};

use serde::{Deserialize, Serialize};
use tauri::State;

pub mod grbl;
pub mod save;
pub mod serial;
pub mod tcp;

/// A duplex byte transport to a machine. `read` returns 0 on timeout rather than erroring.
pub trait Transport: Send {
    fn write_all(&mut self, data: &[u8]) -> Result<(), String>;
    fn read(&mut self, buf: &mut [u8]) -> Result<usize, String>;
}

/// A discovered serial port with a human-friendly driver hint.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct PortInfo {
    pub name: String,
    #[serde(rename = "driverHint")]
    pub driver_hint: String,
}

/// How to open a connection. Mirrors the profile connection shape (`type`: serial | tcp).
#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum ConnectionConfig {
    Serial {
        port: String,
        #[serde(rename = "baudRate")]
        baud_rate: Option<u32>,
    },
    Tcp {
        host: String,
        port: u16,
    },
}

/// Registry of open transports, keyed by connection id.
#[derive(Default)]
pub struct ConnectionManager {
    inner: Mutex<Connections>,
}

/// Each transport sits behind its own lock so blocking I/O on one connection never holds the
/// registry lock; a concurrent disconnect or realtime stop can always reach the registry. Visible
/// to the grbl module so a job's background thread can hold one connection's lock for a whole job.
pub(crate) type TransportHandle = Arc<Mutex<Box<dyn Transport>>>;

#[derive(Default)]
struct Connections {
    next_id: u64,
    open: HashMap<String, TransportHandle>,
}

impl ConnectionManager {
    /// Number of currently open connections (test helper).
    #[cfg(test)]
    pub fn open_count(&self) -> usize {
        self.inner.lock().map(|c| c.open.len()).unwrap_or(0)
    }

    /// Register an open transport, returning its new connection id.
    pub fn register(&self, transport: Box<dyn Transport>) -> Result<String, String> {
        let mut inner = self
            .inner
            .lock()
            .map_err(|_| "Connection registry is poisoned".to_string())?;
        inner.next_id += 1;
        let id = format!("conn-{}", inner.next_id);
        inner
            .open
            .insert(id.clone(), Arc::new(Mutex::new(transport)));
        Ok(id)
    }

    /// Close and forget a connection. Unknown ids are an error.
    pub fn remove(&self, id: &str) -> Result<(), String> {
        let mut inner = self
            .inner
            .lock()
            .map_err(|_| "Connection registry is poisoned".to_string())?;
        inner
            .open
            .remove(id)
            .ok_or_else(|| format!("No such connection: {id}"))?;
        Ok(())
    }

    /// Clone out the handle for one connection's transport. Holds the registry lock only long
    /// enough to clone the `Arc`, so blocking I/O on the returned handle never blocks a concurrent
    /// disconnect or realtime stop on the registry itself.
    pub(crate) fn handle(&self, id: &str) -> Result<TransportHandle, String> {
        let inner = self
            .inner
            .lock()
            .map_err(|_| "Connection registry is poisoned".to_string())?;
        inner
            .open
            .get(id)
            .cloned()
            .ok_or_else(|| format!("No such connection: {id}"))
    }

    /// Write one line to a connection and read whatever response is available. This is the basic
    /// transport primitive; the grbl streamer builds character-counting flow control on top of it.
    /// UI-reachable since T-24 (the MDI console), so `line` is validated here, not just by the
    /// frontend: a single realtime byte like `?` is allowed, but embedded control characters or an
    /// oversized line are rejected before anything reaches the machine.
    pub fn send_line(&self, id: &str, line: &str) -> Result<String, String> {
        validate_send_line(line)?;
        let handle = self.handle(id)?;
        let mut transport = handle
            .lock()
            .map_err(|_| "Connection is in use or poisoned".to_string())?;
        transport.write_all(line.as_bytes())?;

        // Poll briefly for a response; read() returns 0 on a timeout rather than erroring.
        let mut buf = [0u8; 512];
        for _ in 0..READ_POLLS {
            let n = transport.read(&mut buf)?;
            if n > 0 {
                return Ok(String::from_utf8_lossy(&buf[..n]).to_string());
            }
        }
        Ok(String::new())
    }
}

/// How many times `send_line` polls for a response before giving up (each read has its own timeout).
const READ_POLLS: usize = 20;

/// Longest line `send_line` accepts, in bytes. Generous for any real G-code/GRBL command line,
/// bounds memory and write size from a malformed or hostile caller.
const MAX_SEND_LINE_LEN: usize = 256;

/// Validate a line before it reaches the machine. Rejects anything over the length cap and any
/// embedded control character, except a single trailing `\r` and/or `\n` (a normal line ending) —
/// a bare realtime byte like `?` has no line ending and is still accepted, since it is itself a
/// printable character, not a control byte.
fn validate_send_line(line: &str) -> Result<(), String> {
    if line.is_empty() {
        return Err("Line must not be empty".to_string());
    }
    if line.len() > MAX_SEND_LINE_LEN {
        return Err(format!("Line exceeds the {MAX_SEND_LINE_LEN}-byte limit"));
    }
    let body = line.trim_end_matches(['\r', '\n']);
    if body.chars().any(|c| c.is_control()) {
        return Err("Line must not contain embedded control characters".to_string());
    }
    Ok(())
}

/// Open a transport for the given configuration (no registry involved; used by `connect` and tests).
pub fn open_transport(config: ConnectionConfig) -> Result<Box<dyn Transport>, String> {
    match config {
        ConnectionConfig::Serial { port, baud_rate } => {
            serial::open(&port, baud_rate.unwrap_or(115200))
        }
        ConnectionConfig::Tcp { host, port } => tcp::open(&host, port),
    }
}

/// List available serial ports, each with a driver hint.
#[tauri::command]
pub fn list_ports() -> Result<Vec<PortInfo>, String> {
    let ports =
        serialport::available_ports().map_err(|e| format!("Failed to list serial ports: {e}"))?;
    Ok(ports
        .into_iter()
        .map(|p| PortInfo {
            name: p.port_name,
            driver_hint: serial::driver_hint(&p.port_type),
        })
        .collect())
}

/// Open a connection and register it, returning its id.
#[tauri::command]
pub fn connect(
    config: ConnectionConfig,
    manager: State<'_, ConnectionManager>,
) -> Result<String, String> {
    let transport = open_transport(config)?;
    manager.register(transport)
}

/// Close and forget a connection. Unknown ids are an error. Stops any job running on this
/// connection first (best-effort: the stop is signalled, not waited for) so a disconnect cannot
/// leave G-code still streaming to the machine behind the user's back.
#[tauri::command]
pub fn disconnect(
    id: String,
    manager: State<'_, ConnectionManager>,
    jobs: State<'_, grbl::JobManager>,
) -> Result<(), String> {
    let _ = jobs.stop_for_connection(&id);
    manager.remove(&id)
}

/// Write one line to an open connection and return any immediate response.
#[tauri::command]
pub fn send_line(
    id: String,
    line: String,
    manager: State<'_, ConnectionManager>,
) -> Result<String, String> {
    manager.send_line(&id, &line)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpListener;

    #[test]
    fn list_ports_does_not_error() {
        // CI has no serial devices; listing should still succeed (possibly empty).
        assert!(list_ports().is_ok());
    }

    #[test]
    fn register_and_remove_track_open_connections() {
        // Use a real loopback TCP transport so we exercise the registry end to end.
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let transport = open_transport(ConnectionConfig::Tcp {
            host: "127.0.0.1".to_string(),
            port,
        })
        .unwrap();

        let manager = ConnectionManager::default();
        assert_eq!(manager.open_count(), 0);
        let id = manager.register(transport).unwrap();
        assert_eq!(manager.open_count(), 1);
        assert!(manager.remove(&id).is_ok());
        assert_eq!(manager.open_count(), 0);
        assert!(manager.remove(&id).is_err()); // double-remove is an error
    }

    #[test]
    fn send_line_writes_and_reads_a_response() {
        use std::io::{Read, Write};
        use std::net::TcpListener;
        use std::thread;

        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let server = thread::spawn(move || {
            let (mut sock, _) = listener.accept().unwrap();
            let mut buf = [0u8; 64];
            let n = sock.read(&mut buf).unwrap();
            assert_eq!(&buf[..n], b"G0 X0\n");
            sock.write_all(b"ok\n").unwrap();
        });

        let manager = ConnectionManager::default();
        let transport = open_transport(ConnectionConfig::Tcp {
            host: "127.0.0.1".to_string(),
            port,
        })
        .unwrap();
        let id = manager.register(transport).unwrap();

        let response = manager.send_line(&id, "G0 X0\n").unwrap();
        assert_eq!(response, "ok\n");
        assert!(manager.send_line("conn-nope", "x").is_err());
        server.join().unwrap();
    }

    #[test]
    fn validate_send_line_accepts_normal_lines_and_a_bare_realtime_byte() {
        assert!(validate_send_line("G0 X0\n").is_ok());
        assert!(validate_send_line("$J=G91 G21 X1 F500\n").is_ok());
        assert!(validate_send_line("?").is_ok()); // GRBL's realtime status query, no line ending
        assert!(validate_send_line("G0 X0\r\n").is_ok());
    }

    #[test]
    fn validate_send_line_rejects_empty_and_oversized_lines() {
        assert!(validate_send_line("").is_err());
        let too_long = "G0 X0".repeat(100);
        assert!(validate_send_line(&too_long).is_err());
    }

    #[test]
    fn validate_send_line_rejects_embedded_control_characters() {
        // A second newline in the middle, not just at the end, is a hidden second line.
        assert!(validate_send_line("G0 X0\nG0 Y0\n").is_err());
        assert!(validate_send_line("G0 X0\x00").is_err());
        assert!(validate_send_line("G0 X0\x1b[31m").is_err()); // an ANSI escape sequence
    }
}
