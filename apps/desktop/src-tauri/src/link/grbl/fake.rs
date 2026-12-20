//! A fake GRBL device for streamer tests (C-08, T-12). Implements `Transport` entirely in memory:
//! no real I/O, no threads, fully deterministic. Models GRBL's character-counting RX buffer and
//! its line-by-line "ok" responses, with a configurable per-line processing delay so tests can
//! prove several lines are genuinely in flight at once (not just one-at-a-time).

use std::collections::VecDeque;

use super::super::Transport;

/// What the fake should say once a line reaches the front of its queue and finishes "processing".
#[derive(Debug, Clone)]
enum Verdict {
    Ok,
    Error(String),
    Alarm(String),
}

struct PendingLine {
    byte_len: usize,
    ticks_left: usize,
    verdict: Verdict,
}

/// In-memory GRBL test double. `rx_buffer_capacity` mirrors the real 127-byte RX buffer; any write
/// that would exceed it is an error, so a streamer bug shows up as a test failure, not silent data
/// loss. Each `read()` call "ticks" the oldest pending line once; after `ticks_per_line` ticks it
/// resolves (ok, by default) and its response is queued for the caller to read.
pub struct FakeGrbl {
    rx_buffer_capacity: usize,
    rx_used: usize,
    pending: VecDeque<PendingLine>,
    outgoing: VecDeque<u8>,
    ticks_per_line: usize,
    accepted_count: usize,
    /// 0-based index (within accepted lines) to resolve with an error/alarm instead of ok.
    inject_at: Option<(usize, Verdict)>,
}

impl FakeGrbl {
    pub fn new(rx_buffer_capacity: usize, ticks_per_line: usize) -> Self {
        Self {
            rx_buffer_capacity,
            rx_used: 0,
            pending: VecDeque::new(),
            outgoing: VecDeque::new(),
            ticks_per_line: ticks_per_line.max(1),
            accepted_count: 0,
            inject_at: None,
        }
    }

    /// The nth accepted line (0-based) resolves with `error:N` instead of `ok`.
    pub fn inject_error(&mut self, line_index: usize, code: u32) {
        self.inject_at = Some((line_index, Verdict::Error(format!("error:{code}"))));
    }

    /// The nth accepted line (0-based) resolves with `ALARM:N` instead of `ok`.
    pub fn inject_alarm(&mut self, line_index: usize, code: u32) {
        self.inject_at = Some((line_index, Verdict::Alarm(format!("ALARM:{code}"))));
    }

    /// Peak bytes ever held in the RX buffer at once (test introspection).
    pub fn rx_used_now(&self) -> usize {
        self.rx_used
    }

    fn queue_response(&mut self, text: &str) {
        self.outgoing.extend(text.as_bytes());
        self.outgoing.push_back(b'\n');
    }
}

impl Transport for FakeGrbl {
    fn write_all(&mut self, data: &[u8]) -> Result<(), String> {
        // Single-byte realtime commands bypass the line buffer entirely, as on real GRBL.
        if data.len() == 1 {
            match data[0] {
                0x21 | 0x7e | 0x18 => return Ok(()), // feed hold, cycle start, soft reset
                0x3f => {
                    self.queue_response("<Idle|MPos:0.000,0.000,0.000>");
                    return Ok(());
                }
                _ => {}
            }
        }

        let len = data.len();
        if self.rx_used + len > self.rx_buffer_capacity {
            return Err(format!(
                "FakeGrbl RX buffer overflow: {} + {len} > {}",
                self.rx_used, self.rx_buffer_capacity
            ));
        }
        self.rx_used += len;

        let verdict = match &self.inject_at {
            Some((idx, v)) if *idx == self.accepted_count => v.clone(),
            _ => Verdict::Ok,
        };
        self.pending.push_back(PendingLine {
            byte_len: len,
            ticks_left: self.ticks_per_line,
            verdict,
        });
        self.accepted_count += 1;
        Ok(())
    }

    fn read(&mut self, buf: &mut [u8]) -> Result<usize, String> {
        if let Some(front) = self.pending.front_mut() {
            front.ticks_left = front.ticks_left.saturating_sub(1);
            if front.ticks_left == 0 {
                let line = self.pending.pop_front().unwrap();
                self.rx_used -= line.byte_len;
                match line.verdict {
                    Verdict::Ok => self.queue_response("ok"),
                    Verdict::Error(msg) => self.queue_response(&msg),
                    Verdict::Alarm(msg) => self.queue_response(&msg),
                }
            }
        }

        if self.outgoing.is_empty() {
            return Ok(0);
        }
        let n = buf.len().min(self.outgoing.len());
        for slot in buf.iter_mut().take(n) {
            *slot = self.outgoing.pop_front().unwrap();
        }
        Ok(n)
    }
}
