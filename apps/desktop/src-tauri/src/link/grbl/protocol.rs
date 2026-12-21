//! GRBL 1.1 character-counting streamer (C-08, T-12). Pure and transport-agnostic: `stream()`
//! drives any `Transport`, so the same code runs against a real serial/TCP connection or the
//! in-memory `FakeGrbl` test double. Architecture (docs/ARCHITECTURE.md, Interfaces) already fixes
//! the protocol this implements: a 127-byte RX buffer tracked by character counting, realtime `!`
//! (feed hold) / `~` (cycle start) / 0x18 (soft reset) / `?` (status), and a 30s no-`ok` timeout
//! that holds and alarms rather than aborting outright.

use std::collections::VecDeque;
use std::time::{Duration, Instant};

use serde::Serialize;

use super::super::Transport;

/// Feed hold: pause without losing position.
const FEED_HOLD: u8 = 0x21; // '!'
/// Cycle start / resume after a hold.
const CYCLE_START: u8 = 0x7e; // '~'
/// Soft reset: abort the running program.
const SOFT_RESET: u8 = 0x18; // Ctrl-X
/// Status report request.
const STATUS_QUERY: u8 = 0x3f; // '?'

/// Cap on the unterminated-response buffer. A real GRBL line/status report is a few dozen bytes;
/// a device that never sends `\n` must not be allowed to grow this without bound.
const MAX_PARTIAL_BYTES: usize = 4096;

/// A control request the caller can inject between streaming steps. Checked every loop iteration,
/// so it reaches the wire before the next line is queued (the "sent immediately" requirement).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Control {
    Hold,
    Resume,
    Stop,
    Status,
}

/// Progress and outcome events, reported as they happen so a caller (T-13) can update the UI.
/// Serialized adjacently-tagged (`{"type": "...", "data": ...}`) for the `grbl-job-event` Tauri
/// event payload emitted by `commands::start_job`.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "type", content = "data", rename_all = "camelCase")]
pub enum StreamEvent {
    Sent {
        line: usize,
    },
    Acked {
        line: usize,
    },
    Held,
    Resumed,
    /// A status report (`<...>`) arrived; not tied to any particular line.
    Status(String),
    /// The job finished: every line was sent and acknowledged.
    Done,
    /// `Control::Stop` was issued; a soft reset was sent and streaming ended at this line.
    Stopped {
        line: usize,
    },
    /// GRBL rejected a line (`error:N`); streaming stops and this is the offending line.
    Error {
        line: usize,
        message: String,
    },
    /// GRBL raised an alarm. `recoverable` distinguishes two different triggers: a device
    /// `ALARM:N` response ends `stream()` immediately (like `Error`) — the job is already gone,
    /// so Resume/Stop would fail against a job the registry no longer has. The no-ok-for-30s
    /// timeout, by contrast, only holds (`held = true`) and keeps the job alive, so it alone is
    /// genuinely resumable.
    Alarm {
        line: usize,
        message: String,
        recoverable: bool,
    },
    /// The transport itself failed (e.g. a lost connection); this is the line reached so far.
    ConnectionLost {
        line: usize,
    },
}

#[derive(Debug, Clone, Copy)]
pub struct StreamConfig {
    /// GRBL's RX buffer size in bytes; a line is queued only if it fits within what's unacked.
    pub rx_buffer_bytes: usize,
    /// How long to wait for an `ok` before holding and raising an alarm.
    pub ack_timeout: Duration,
}

impl Default for StreamConfig {
    fn default() -> Self {
        Self {
            rx_buffer_bytes: 127,
            ack_timeout: Duration::from_secs(30),
        }
    }
}

struct InFlight {
    line: usize,
    byte_len: usize,
    sent_at: Instant,
}

/// Stream `lines` to `transport` using GRBL's character-counting protocol. `poll_control` is
/// called once per loop iteration (cheap; must not block) so hold/resume/stop reach the wire
/// promptly. `on_event` is called for every progress/outcome event. Returns `Ok(())` once the job
/// reaches a terminal state (Done, Stopped, Error, Alarm, ConnectionLost) — all of those are
/// reported as events, not as an `Err`; `Err` is reserved for a poisoned/unusable transport.
pub fn stream(
    transport: &mut dyn Transport,
    lines: &[String],
    config: StreamConfig,
    mut poll_control: impl FnMut() -> Option<Control>,
    mut on_event: impl FnMut(StreamEvent),
) -> Result<(), String> {
    let mut next_line = 0usize;
    let mut in_flight: VecDeque<InFlight> = VecDeque::new();
    let mut bytes_in_flight = 0usize;
    let mut held = false;
    let mut read_buf = [0u8; 256];
    let mut partial = String::new();

    loop {
        if let Some(ctrl) = poll_control() {
            match ctrl {
                Control::Hold => {
                    transport.write_all(&[FEED_HOLD])?;
                    held = true;
                    on_event(StreamEvent::Held);
                }
                Control::Resume => {
                    transport.write_all(&[CYCLE_START])?;
                    held = false;
                    // Lines already sent were not timed out by the device while held; restart
                    // their ack-timeout clock from now, or the hold duration itself (however
                    // short) could immediately trip a fresh timeout on the very next check.
                    let now = Instant::now();
                    for pending in in_flight.iter_mut() {
                        pending.sent_at = now;
                    }
                    on_event(StreamEvent::Resumed);
                }
                Control::Status => {
                    transport.write_all(&[STATUS_QUERY])?;
                }
                Control::Stop => {
                    transport.write_all(&[SOFT_RESET])?;
                    let line = in_flight.front().map_or(next_line, |f| f.line);
                    on_event(StreamEvent::Stopped { line });
                    return Ok(());
                }
            }
        }

        while !held && next_line < lines.len() {
            let byte_len = lines[next_line].len() + 1; // + newline
            if bytes_in_flight + byte_len > config.rx_buffer_bytes {
                break;
            }
            let mut data = lines[next_line].clone().into_bytes();
            data.push(b'\n');
            if let Err(e) = transport.write_all(&data) {
                on_event(StreamEvent::ConnectionLost { line: next_line });
                return Err(e);
            }
            in_flight.push_back(InFlight {
                line: next_line,
                byte_len,
                sent_at: Instant::now(),
            });
            bytes_in_flight += byte_len;
            on_event(StreamEvent::Sent { line: next_line });
            next_line += 1;
        }

        if next_line >= lines.len() && in_flight.is_empty() {
            on_event(StreamEvent::Done);
            return Ok(());
        }

        let n = match transport.read(&mut read_buf) {
            Ok(n) => n,
            Err(e) => {
                let line = in_flight.front().map_or(next_line, |f| f.line);
                on_event(StreamEvent::ConnectionLost { line });
                return Err(e);
            }
        };
        if n > 0 {
            partial.push_str(&String::from_utf8_lossy(&read_buf[..n]));
            if partial.len() > MAX_PARTIAL_BYTES {
                // No newline in a very long stretch of bytes: a malformed or adversarial device,
                // not a real GRBL. Treat the connection as unusable rather than growing forever.
                let line = in_flight.front().map_or(next_line, |f| f.line);
                on_event(StreamEvent::ConnectionLost { line });
                return Err(format!(
                    "No line terminator within {MAX_PARTIAL_BYTES} bytes; device response unreadable"
                ));
            }
            while let Some(idx) = partial.find('\n') {
                let resp = partial[..idx].trim().to_string();
                partial.drain(..=idx);
                if resp.is_empty() {
                    continue;
                }

                if resp.starts_with('<') {
                    on_event(StreamEvent::Status(resp));
                    continue;
                }

                // Only a recognised response consumes a pending line; unrecognised firmware
                // noise (e.g. a startup banner) must not silently remove an outstanding line
                // from the in-flight accounting, which would corrupt the byte-counting window.
                if resp.eq_ignore_ascii_case("ok") {
                    if let Some(front) = in_flight.pop_front() {
                        bytes_in_flight -= front.byte_len;
                        on_event(StreamEvent::Acked { line: front.line });
                    }
                    // else: unsolicited "ok" with nothing outstanding; ignore.
                } else if resp.starts_with("error:") {
                    let line = in_flight.pop_front().map_or(next_line, |front| {
                        bytes_in_flight -= front.byte_len;
                        front.line
                    });
                    on_event(StreamEvent::Error {
                        line,
                        message: resp,
                    });
                    return Ok(());
                } else if resp.starts_with("ALARM:") {
                    let line = in_flight.pop_front().map_or(next_line, |front| {
                        bytes_in_flight -= front.byte_len;
                        front.line
                    });
                    on_event(StreamEvent::Alarm {
                        line,
                        message: resp,
                        recoverable: false,
                    });
                    return Ok(());
                }
                // Anything else is noise from an unknown firmware message; drop it without
                // touching in_flight.
            }
        }

        if let Some(front) = in_flight.front()
            && !held
            && front.sent_at.elapsed() > config.ack_timeout
        {
            held = true;
            on_event(StreamEvent::Alarm {
                line: front.line,
                message: format!("No response for {:?}", config.ack_timeout),
                recoverable: true,
            });
        }
    }
}

#[cfg(test)]
mod tests {
    use super::super::fake::FakeGrbl;
    use super::*;

    fn gcode_lines(n: usize) -> Vec<String> {
        // Each line is "G1 X<i> Y<i>\n" minus the newline (stream() adds it); ~12-14 bytes/line.
        (0..n).map(|i| format!("G1 X{i} Y{i}")).collect()
    }

    /// AC1: the fake's 127-byte buffer is never overfilled (FakeGrbl itself errors if it would
    /// be) and never starves — proven by checking more than one line's worth of bytes was ever
    /// in flight at once, i.e. the streamer did not wait for each `ok` before sending the next.
    #[test]
    fn never_overflows_the_buffer_and_keeps_it_fed() {
        let lines = gcode_lines(30); // ~30*13 = 390 bytes total, well over 127
        let mut fake = FakeGrbl::new(127, 3); // each line takes 3 read() ticks to ack
        let mut events = Vec::new();

        let result = stream(
            &mut fake,
            &lines,
            StreamConfig::default(),
            || None,
            |e| events.push(e),
        );

        assert!(result.is_ok());
        assert_eq!(events.last(), Some(&StreamEvent::Done));
        let sent = events
            .iter()
            .filter(|e| matches!(e, StreamEvent::Sent { .. }))
            .count();
        assert_eq!(sent, lines.len());
        let acked = events
            .iter()
            .filter(|e| matches!(e, StreamEvent::Acked { .. }))
            .count();
        assert_eq!(acked, lines.len());
        // The fake never raised an overflow error (it would have returned Err if the 127-byte
        // cap had been exceeded), and every line was fully drained by the end of the job.
        assert_eq!(fake.rx_used_now(), 0);
    }

    #[test]
    fn multiple_lines_are_genuinely_in_flight_at_once() {
        // A slow-to-ack fake with lines that nearly fill the buffer: if the streamer only ever
        // kept one line outstanding, bytes-in-flight would never exceed a single line's length.
        let lines = gcode_lines(10); // ~13 bytes each
        let mut fake = FakeGrbl::new(127, 50); // slow acks: plenty of time to queue more
        let mut sent_before_first_ack = 0usize;
        let mut acked_seen = false;

        stream(
            &mut fake,
            &lines,
            StreamConfig::default(),
            || None,
            |e| match e {
                StreamEvent::Sent { .. } if !acked_seen => sent_before_first_ack += 1,
                StreamEvent::Acked { .. } => acked_seen = true,
                _ => {}
            },
        )
        .unwrap();

        assert!(
            sent_before_first_ack > 1,
            "expected several lines queued before the first ack, got {sent_before_first_ack}"
        );
    }

    #[test]
    fn stops_on_a_grbl_error_and_reports_the_line() {
        // A small rx_buffer forces lines to be queued one at a time, so once the error for line 2
        // arrives, later lines genuinely have not been sent yet (distinct from the default-sized
        // buffer, where all 5 short lines would already be queued before any response returns).
        let lines = gcode_lines(5);
        let mut fake = FakeGrbl::new(14, 1); // only one ~13-byte line fits at a time
        fake.inject_error(2, 20); // the 3rd accepted line (0-based index 2) is rejected

        let mut events = Vec::new();
        stream(
            &mut fake,
            &lines,
            StreamConfig {
                rx_buffer_bytes: 14,
                ..StreamConfig::default()
            },
            || None,
            |e| events.push(e),
        )
        .unwrap();

        match events.last() {
            Some(StreamEvent::Error { line, message }) => {
                assert_eq!(*line, 2);
                assert!(message.contains("error:20"));
            }
            other => panic!("expected an Error event, got {other:?}"),
        }
        // Streaming stopped: lines after the rejected one were never sent.
        assert!(
            !events
                .iter()
                .any(|e| matches!(e, StreamEvent::Sent { line } if *line > 2))
        );
    }

    #[test]
    fn alarm_from_grbl_is_reported_with_its_line() {
        let lines = gcode_lines(3);
        let mut fake = FakeGrbl::new(127, 1);
        fake.inject_alarm(1, 9);

        let mut events = Vec::new();
        stream(
            &mut fake,
            &lines,
            StreamConfig::default(),
            || None,
            |e| events.push(e),
        )
        .unwrap();

        match events.last() {
            Some(StreamEvent::Alarm {
                line,
                message,
                recoverable,
            }) => {
                assert_eq!(*line, 1);
                assert!(message.contains("ALARM:9"));
                // A device-originated ALARM ends the job; Resume/Stop would fail against it.
                assert!(!recoverable);
            }
            other => panic!("expected an Alarm event, got {other:?}"),
        }
    }

    #[test]
    fn hold_sends_feed_hold_immediately_and_pauses_new_lines() {
        let lines = gcode_lines(20);
        let mut fake = FakeGrbl::new(127, 5);
        let mut calls = 0usize;
        let mut events = Vec::new();

        stream(
            &mut fake,
            &lines,
            StreamConfig::default(),
            move || {
                calls += 1;
                // Hold on the very first iteration, before any line is sent.
                if calls == 1 {
                    Some(Control::Hold)
                } else if calls == 40 {
                    Some(Control::Resume)
                } else if calls == 41 {
                    Some(Control::Stop)
                } else {
                    None
                }
            },
            |e| events.push(e),
        )
        .unwrap();

        assert_eq!(events.first(), Some(&StreamEvent::Held));
        // No line was sent while held: the Held event precedes any Sent event.
        let held_idx = events.iter().position(|e| *e == StreamEvent::Held).unwrap();
        let first_sent_idx = events
            .iter()
            .position(|e| matches!(e, StreamEvent::Sent { .. }));
        if let Some(sent_idx) = first_sent_idx {
            assert!(held_idx < sent_idx);
        }
        assert!(events.contains(&StreamEvent::Resumed));
        assert!(matches!(events.last(), Some(StreamEvent::Stopped { .. })));
    }

    #[test]
    fn status_query_surfaces_a_status_event_without_consuming_an_ack() {
        let lines = gcode_lines(2);
        let mut fake = FakeGrbl::new(127, 2);
        let mut calls = 0usize;
        let mut events = Vec::new();

        stream(
            &mut fake,
            &lines,
            StreamConfig::default(),
            move || {
                calls += 1;
                if calls == 2 {
                    Some(Control::Status)
                } else {
                    None
                }
            },
            |e| events.push(e),
        )
        .unwrap();

        assert!(
            events
                .iter()
                .any(|e| matches!(e, StreamEvent::Status(s) if s.starts_with('<')))
        );
        assert_eq!(events.last(), Some(&StreamEvent::Done));
        let acked = events
            .iter()
            .filter(|e| matches!(e, StreamEvent::Acked { .. }))
            .count();
        assert_eq!(acked, lines.len());
    }

    #[test]
    fn no_ack_within_the_timeout_holds_and_raises_an_alarm() {
        // A fake that never resolves a line (huge tick count) combined with a tiny timeout lets
        // the test observe the 30s-no-ok rule deterministically and fast.
        let lines = gcode_lines(1);
        let mut fake = FakeGrbl::new(127, usize::MAX / 2);
        let config = StreamConfig {
            rx_buffer_bytes: 127,
            ack_timeout: Duration::from_millis(5),
        };
        let mut events = Vec::new();
        let mut calls = 0usize;

        // No shared state between the two closures: poll_control just paces itself with a short
        // sleep and gives up after enough iterations to guarantee the 5ms timeout has elapsed,
        // then stops the job so the test terminates; the alarm is asserted from `events` after.
        stream(
            &mut fake,
            &lines,
            config,
            move || {
                calls += 1;
                std::thread::sleep(Duration::from_millis(2));
                if calls >= 10 {
                    Some(Control::Stop)
                } else {
                    None
                }
            },
            |e| events.push(e),
        )
        .unwrap();

        // Unlike a device ALARM, the ack-timeout alarm keeps the job alive (recoverable), which
        // is exactly why a Stop is needed afterwards to end this test's job at all.
        assert!(events.iter().any(|e| matches!(
            e,
            StreamEvent::Alarm {
                recoverable: true,
                ..
            }
        )));
        assert!(matches!(events.last(), Some(StreamEvent::Stopped { .. })));
    }

    #[test]
    fn resume_after_a_timeout_alarm_does_not_immediately_retrigger() {
        // A never-acking fake with a tiny timeout: let the alarm fire once (around the 3rd poll,
        // ~6ms in), then Resume. Without refreshing the in-flight timestamps, the stale sent_at
        // (set long before the hold) immediately re-triggers a second Alarm in the very same
        // loop iteration as the Resume — before any real time could have elapsed since resuming.
        let lines = gcode_lines(1);
        let mut fake = FakeGrbl::new(127, usize::MAX / 2);
        let config = StreamConfig {
            rx_buffer_bytes: 127,
            ack_timeout: Duration::from_millis(5),
        };
        let mut events = Vec::new();
        let mut calls = 0usize;
        let mut resumed = false;

        stream(
            &mut fake,
            &lines,
            config,
            move || {
                calls += 1;
                std::thread::sleep(Duration::from_millis(2));
                if !resumed && calls >= 5 {
                    resumed = true;
                    Some(Control::Resume)
                } else if calls >= 6 {
                    Some(Control::Stop)
                } else {
                    None
                }
            },
            |e| events.push(e),
        )
        .unwrap();

        let alarms = events
            .iter()
            .filter(|e| matches!(e, StreamEvent::Alarm { .. }))
            .count();
        assert_eq!(
            alarms, 1,
            "resume must not immediately retrigger the ack timeout, got {alarms} alarms: {events:?}"
        );
        assert!(events.contains(&StreamEvent::Resumed));
    }

    #[test]
    fn unrecognised_firmware_noise_does_not_corrupt_in_flight_accounting() {
        // Emits an unsolicited banner line ahead of each real "ok", simulating e.g. GRBL's
        // startup message. A correct implementation ignores the banner without consuming a
        // pending line's slot, so every real line still gets its own Acked event.
        struct NoisyGrbl {
            banner_sent: bool,
            pending_lines: usize,
        }
        impl Transport for NoisyGrbl {
            fn write_all(&mut self, data: &[u8]) -> Result<(), String> {
                if data.len() > 1 {
                    self.pending_lines += 1;
                }
                Ok(())
            }
            fn read(&mut self, buf: &mut [u8]) -> Result<usize, String> {
                let mut resp = String::new();
                if !self.banner_sent {
                    self.banner_sent = true;
                    resp.push_str("Grbl 1.1h ['$' for help]\n");
                }
                if self.pending_lines > 0 {
                    self.pending_lines -= 1;
                    resp.push_str("ok\n");
                }
                if resp.is_empty() {
                    return Ok(0);
                }
                let bytes = resp.as_bytes();
                let n = bytes.len().min(buf.len());
                buf[..n].copy_from_slice(&bytes[..n]);
                Ok(n)
            }
        }

        let lines = gcode_lines(2);
        let mut transport = NoisyGrbl {
            banner_sent: false,
            pending_lines: 0,
        };
        let mut events = Vec::new();
        stream(
            &mut transport,
            &lines,
            StreamConfig::default(),
            || None,
            |e| events.push(e),
        )
        .unwrap();

        assert_eq!(events.last(), Some(&StreamEvent::Done));
        assert!(events.contains(&StreamEvent::Acked { line: 0 }));
        assert!(events.contains(&StreamEvent::Acked { line: 1 }));
    }

    #[test]
    fn connection_loss_is_reported_with_the_line_reached() {
        struct DyingTransport {
            fail_after_writes: usize,
            writes: usize,
        }
        impl Transport for DyingTransport {
            fn write_all(&mut self, _data: &[u8]) -> Result<(), String> {
                self.writes += 1;
                if self.writes > self.fail_after_writes {
                    return Err("connection reset".to_string());
                }
                Ok(())
            }
            fn read(&mut self, _buf: &mut [u8]) -> Result<usize, String> {
                Ok(0)
            }
        }

        let lines = gcode_lines(5);
        let mut transport = DyingTransport {
            fail_after_writes: 2,
            writes: 0,
        };
        let mut events = Vec::new();
        let result = stream(
            &mut transport,
            &lines,
            StreamConfig::default(),
            || None,
            |e| events.push(e),
        );

        assert!(result.is_err());
        assert!(matches!(
            events.last(),
            Some(StreamEvent::ConnectionLost { .. })
        ));
    }

    #[test]
    fn a_device_that_never_sends_a_newline_is_rejected_not_grown_forever() {
        // Streams bytes with no '\n' at all, well past MAX_PARTIAL_BYTES, to prove the response
        // buffer is capped rather than growing without bound on a malformed/adversarial device.
        struct GarbageTransport {
            remaining: usize,
        }
        impl Transport for GarbageTransport {
            fn write_all(&mut self, _data: &[u8]) -> Result<(), String> {
                Ok(())
            }
            fn read(&mut self, buf: &mut [u8]) -> Result<usize, String> {
                if self.remaining == 0 {
                    return Ok(0);
                }
                let n = buf.len().min(self.remaining);
                buf[..n].fill(b'x');
                self.remaining -= n;
                Ok(n)
            }
        }

        let lines = gcode_lines(1);
        let mut transport = GarbageTransport {
            remaining: MAX_PARTIAL_BYTES * 2,
        };
        let mut events = Vec::new();
        let result = stream(
            &mut transport,
            &lines,
            StreamConfig::default(),
            || None,
            |e| events.push(e),
        );

        assert!(result.is_err());
        assert!(matches!(
            events.last(),
            Some(StreamEvent::ConnectionLost { .. })
        ));
    }

    #[test]
    fn empty_job_completes_immediately() {
        let mut fake = FakeGrbl::new(127, 1);
        let mut events = Vec::new();
        stream(
            &mut fake,
            &[],
            StreamConfig::default(),
            || None,
            |e| events.push(e),
        )
        .unwrap();
        assert_eq!(events, vec![StreamEvent::Done]);
    }
}
