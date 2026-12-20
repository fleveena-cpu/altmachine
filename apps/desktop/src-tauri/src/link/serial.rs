//! Serial transport over the serialport crate (C-08).

use std::io::{Read, Write};
use std::time::Duration;

use serialport::{SerialPort, SerialPortType};

use super::Transport;

/// Read/write timeout for serial I/O. Opening a serial port is effectively immediate.
const IO_TIMEOUT: Duration = Duration::from_millis(500);

struct SerialTransport {
    port: Box<dyn SerialPort>,
}

impl Transport for SerialTransport {
    fn write_all(&mut self, data: &[u8]) -> Result<(), String> {
        Write::write_all(&mut self.port, data).map_err(|e| format!("Serial write failed: {e}"))
    }

    fn read(&mut self, buf: &mut [u8]) -> Result<usize, String> {
        match Read::read(&mut self.port, buf) {
            Ok(n) => Ok(n),
            // A timeout just means no data yet; the caller polls again.
            Err(e) if e.kind() == std::io::ErrorKind::TimedOut => Ok(0),
            Err(e) => Err(format!("Serial read failed: {e}")),
        }
    }
}

/// Open a serial port at the given baud rate. On Linux, a permission error includes a dialout hint.
pub fn open(port: &str, baud: u32) -> Result<Box<dyn Transport>, String> {
    match serialport::new(port, baud).timeout(IO_TIMEOUT).open() {
        Ok(p) => Ok(Box::new(SerialTransport { port: p })),
        Err(e) if e.kind == serialport::ErrorKind::NoDevice => {
            Err(format!("No device at {port}. Check it is connected."))
        }
        Err(e) => {
            let io_denied = matches!(
                e.kind,
                serialport::ErrorKind::Io(std::io::ErrorKind::PermissionDenied)
            );
            if io_denied {
                Err(format!(
                    "Permission denied opening {port}. On Linux, add your user to the 'dialout' \
                     group (sudo usermod -aG dialout $USER) and log out and back in."
                ))
            } else {
                Err(format!("Failed to open {port}: {e}"))
            }
        }
    }
}

/// Map a serial port type to a short driver hint for the UI.
pub fn driver_hint(kind: &SerialPortType) -> String {
    match kind {
        SerialPortType::UsbPort(info) => match &info.product {
            Some(product) => format!("USB: {product}"),
            None => "USB serial".to_string(),
        },
        SerialPortType::PciPort => "PCI serial".to_string(),
        SerialPortType::BluetoothPort => "Bluetooth serial".to_string(),
        SerialPortType::Unknown => "Serial".to_string(),
    }
}
