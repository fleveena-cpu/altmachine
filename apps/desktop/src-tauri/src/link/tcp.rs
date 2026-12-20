//! TCP transport over std::net (C-08), for networked GRBL controllers.

use std::io::{Read, Write};
use std::net::{TcpStream, ToSocketAddrs};
use std::time::Duration;

use super::Transport;

/// Connections must open within this window or return a clear error (acceptance criterion).
const CONNECT_TIMEOUT: Duration = Duration::from_secs(5);
const IO_TIMEOUT: Duration = Duration::from_millis(500);

struct TcpTransport {
    stream: TcpStream,
}

impl Transport for TcpTransport {
    fn write_all(&mut self, data: &[u8]) -> Result<(), String> {
        Write::write_all(&mut self.stream, data).map_err(|e| format!("Network write failed: {e}"))
    }

    fn read(&mut self, buf: &mut [u8]) -> Result<usize, String> {
        match Read::read(&mut self.stream, buf) {
            Ok(n) => Ok(n),
            Err(e)
                if e.kind() == std::io::ErrorKind::TimedOut
                    || e.kind() == std::io::ErrorKind::WouldBlock =>
            {
                Ok(0)
            }
            Err(e) => Err(format!("Network read failed: {e}")),
        }
    }
}

/// Connect to `host:port`, timing out after 5 seconds.
pub fn open(host: &str, port: u16) -> Result<Box<dyn Transport>, String> {
    if host.trim().is_empty() {
        return Err("No host provided".to_string());
    }
    let addr = format!("{host}:{port}");
    let socket_addr = addr
        .to_socket_addrs()
        .map_err(|e| format!("Could not resolve {addr}: {e}"))?
        .next()
        .ok_or_else(|| format!("Could not resolve {addr}"))?;

    let stream = TcpStream::connect_timeout(&socket_addr, CONNECT_TIMEOUT)
        .map_err(|e| format!("Failed to connect to {addr}: {e}"))?;
    stream
        .set_read_timeout(Some(IO_TIMEOUT))
        .map_err(|e| format!("Failed to configure {addr}: {e}"))?;
    Ok(Box::new(TcpTransport { stream }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpListener;
    use std::thread;

    #[test]
    fn rejects_empty_host() {
        assert!(open("", 23).is_err());
    }

    #[test]
    fn connects_and_round_trips_over_loopback() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();

        // Echo one chunk back to the client.
        let server = thread::spawn(move || {
            let (mut sock, _) = listener.accept().unwrap();
            let mut buf = [0u8; 16];
            let n = Read::read(&mut sock, &mut buf).unwrap();
            Write::write_all(&mut sock, &buf[..n]).unwrap();
        });

        let mut transport = open("127.0.0.1", port).expect("should connect");
        transport.write_all(b"ok\n").unwrap();

        let mut buf = [0u8; 16];
        // Read may need a couple of polls; the echo is tiny.
        let mut total = 0;
        for _ in 0..50 {
            total = transport.read(&mut buf).unwrap();
            if total > 0 {
                break;
            }
        }
        assert_eq!(&buf[..total], b"ok\n");
        server.join().unwrap();
    }
}
