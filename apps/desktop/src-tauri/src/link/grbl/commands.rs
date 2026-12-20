//! Tauri commands that run a GRBL job to completion on a background thread (C-08, T-12).
//! Progress is pushed to the frontend as `grbl-job-event` events; hold/resume/stop/status set a
//! shared control slot that the streaming thread checks every loop iteration, so they reach the
//! wire on the next tick rather than waiting for the job to finish (ARCHITECTURE.md's "realtime
//! commands always reachable" requirement).

use std::collections::HashMap;
use std::panic::{self, AssertUnwindSafe};
use std::sync::{Arc, Mutex};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};

use super::super::ConnectionManager;
use super::protocol::{Control, StreamConfig, StreamEvent, stream};

#[derive(Debug, Clone, Serialize)]
struct JobEventPayload {
    #[serde(rename = "jobId")]
    job_id: String,
    event: StreamEvent,
}

type ControlSlot = Arc<Mutex<Option<Control>>>;

/// Hard cap on a job's line count: generous for any real plotter job, but bounds memory from a
/// malformed or hostile caller (security minimum: validate every command argument).
const MAX_JOB_LINES: usize = 200_000;

/// Registry of running jobs, keyed by job id, so hold/resume/stop/status can reach the right
/// background thread, and by connection id, so at most one job runs per connection at a time and
/// `disconnect` can stop whatever is running before removing the connection.
#[derive(Default)]
pub struct JobManager {
    inner: Mutex<Jobs>,
}

#[derive(Default)]
struct Jobs {
    next_id: u64,
    control: HashMap<String, ControlSlot>,
    job_for_connection: HashMap<String, String>,
    connection_for_job: HashMap<String, String>,
}

impl JobManager {
    /// Register a new job for `connection_id`. Fails if a job is already running on that
    /// connection, so a second `start_job` cannot silently queue behind the first and then fire
    /// unexpectedly once it finishes.
    fn register(&self, connection_id: &str) -> Result<(String, ControlSlot), String> {
        let mut inner = self
            .inner
            .lock()
            .map_err(|_| "Job registry is poisoned".to_string())?;
        if inner.job_for_connection.contains_key(connection_id) {
            return Err(format!(
                "A job is already running on connection {connection_id}"
            ));
        }
        inner.next_id += 1;
        let id = format!("job-{}", inner.next_id);
        let slot: ControlSlot = Arc::new(Mutex::new(None));
        inner.control.insert(id.clone(), slot.clone());
        inner
            .job_for_connection
            .insert(connection_id.to_string(), id.clone());
        inner
            .connection_for_job
            .insert(id.clone(), connection_id.to_string());
        Ok((id, slot))
    }

    fn set_control(&self, id: &str, control: Control) -> Result<(), String> {
        let inner = self
            .inner
            .lock()
            .map_err(|_| "Job registry is poisoned".to_string())?;
        let slot = inner
            .control
            .get(id)
            .ok_or_else(|| format!("No such job: {id}"))?;
        *slot
            .lock()
            .map_err(|_| "Job control is poisoned".to_string())? = Some(control);
        Ok(())
    }

    /// Signal `Stop` to whatever job is running on `connection_id`, if any. Not an error if
    /// nothing is running — this is called unconditionally from `disconnect`.
    pub(crate) fn stop_for_connection(&self, connection_id: &str) -> Result<(), String> {
        let job_id = {
            let inner = self
                .inner
                .lock()
                .map_err(|_| "Job registry is poisoned".to_string())?;
            inner.job_for_connection.get(connection_id).cloned()
        };
        match job_id {
            Some(id) => self.set_control(&id, Control::Stop),
            None => Ok(()),
        }
    }

    fn remove(&self, id: &str) {
        if let Ok(mut inner) = self.inner.lock() {
            inner.control.remove(id);
            if let Some(conn_id) = inner.connection_for_job.remove(id) {
                inner.job_for_connection.remove(&conn_id);
            }
        }
    }

    /// Currently running job ids (test helper).
    #[cfg(test)]
    fn running(&self) -> Vec<String> {
        self.inner
            .lock()
            .map(|i| i.control.keys().cloned().collect())
            .unwrap_or_default()
    }
}

/// Start streaming `lines` to an already-open connection. Returns a job id immediately; the job
/// runs on its own thread, holding that connection's transport lock for the whole job. Fails if
/// a job is already running on this connection, or if `lines` is too large or has a line that
/// could never fit the RX window (an empty job is allowed: it completes immediately with no
/// lines sent). Progress arrives via `grbl-job-event` events.
#[tauri::command]
pub fn start_job(
    connection_id: String,
    lines: Vec<String>,
    app: AppHandle,
    connections: State<'_, ConnectionManager>,
    jobs: State<'_, JobManager>,
) -> Result<String, String> {
    if lines.len() > MAX_JOB_LINES {
        return Err(format!(
            "Job has {} lines, exceeding the limit of {MAX_JOB_LINES}",
            lines.len()
        ));
    }
    let config = StreamConfig::default();
    if let Some((i, line)) = lines
        .iter()
        .enumerate()
        .find(|(_, l)| l.len() + 1 > config.rx_buffer_bytes)
    {
        return Err(format!(
            "Line {i} is {} bytes, which can never fit the {}-byte RX buffer",
            line.len() + 1,
            config.rx_buffer_bytes
        ));
    }

    let transport = connections.handle(&connection_id)?;
    let (job_id, control) = jobs.register(&connection_id)?;

    let emit_id = job_id.clone();
    let thread_app = app.clone();
    std::thread::spawn(move || {
        let emit = |thread_app: &AppHandle, event: StreamEvent| {
            let _ = thread_app.emit(
                "grbl-job-event",
                JobEventPayload {
                    job_id: emit_id.clone(),
                    event,
                },
            );
        };

        match transport.lock() {
            Ok(mut guard) => {
                // Guard against a panic inside stream() with catch_unwind: without it, a panic
                // would unwind straight past the registry cleanup below, leaking the job entry
                // and leaving connection_id marked busy forever. Because the panic is caught here
                // rather than propagating further, `guard` is dropped normally afterwards — the
                // transport mutex is not poisoned and the connection stays usable.
                let result = panic::catch_unwind(AssertUnwindSafe(|| {
                    stream(
                        &mut **guard,
                        &lines,
                        StreamConfig::default(),
                        || control.lock().ok().and_then(|mut c| c.take()),
                        |event| emit(&thread_app, event),
                    )
                }));
                if result.is_err() {
                    emit(&thread_app, StreamEvent::ConnectionLost { line: 0 });
                }
            }
            Err(_) => emit(&thread_app, StreamEvent::ConnectionLost { line: 0 }),
        }

        if let Some(jobs) = thread_app.try_state::<JobManager>() {
            jobs.remove(&emit_id);
        }
    });

    Ok(job_id)
}

/// Send a feed hold (`!`) immediately; the streaming thread picks it up on its next loop tick.
#[tauri::command]
pub fn hold_job(job_id: String, jobs: State<'_, JobManager>) -> Result<(), String> {
    jobs.set_control(&job_id, Control::Hold)
}

/// Send a cycle start (`~`), resuming a held job.
#[tauri::command]
pub fn resume_job(job_id: String, jobs: State<'_, JobManager>) -> Result<(), String> {
    jobs.set_control(&job_id, Control::Resume)
}

/// Send a soft reset (0x18) and end the job.
#[tauri::command]
pub fn stop_job(job_id: String, jobs: State<'_, JobManager>) -> Result<(), String> {
    jobs.set_control(&job_id, Control::Stop)
}

/// Request a status report (`?`); the response arrives as a `StreamEvent::Status` event.
#[tauri::command]
pub fn query_job_status(job_id: String, jobs: State<'_, JobManager>) -> Result<(), String> {
    jobs.set_control(&job_id, Control::Status)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn set_control_fails_for_an_unknown_job() {
        let jobs = JobManager::default();
        assert!(jobs.set_control("job-nope", Control::Hold).is_err());
    }

    #[test]
    fn register_tracks_the_job_until_removed() {
        let jobs = JobManager::default();
        let (id, _slot) = jobs.register("conn-1").unwrap();
        assert_eq!(jobs.running(), vec![id.clone()]);
        assert!(jobs.set_control(&id, Control::Stop).is_ok());
        jobs.remove(&id);
        assert!(jobs.running().is_empty());
        assert!(jobs.set_control(&id, Control::Stop).is_err());
    }

    #[test]
    fn control_slot_delivers_the_latest_request() {
        let jobs = JobManager::default();
        let (id, slot) = jobs.register("conn-1").unwrap();
        jobs.set_control(&id, Control::Hold).unwrap();
        assert_eq!(slot.lock().unwrap().take(), Some(Control::Hold));
        // Taking clears the slot until the next set_control.
        assert_eq!(*slot.lock().unwrap(), None);
    }

    #[test]
    fn only_one_job_per_connection_at_a_time() {
        let jobs = JobManager::default();
        let (first, _slot) = jobs.register("conn-1").unwrap();
        assert!(jobs.register("conn-1").is_err());
        // A different connection is unaffected.
        assert!(jobs.register("conn-2").is_ok());
        jobs.remove(&first);
        // Once the first job is removed, the connection is free again.
        assert!(jobs.register("conn-1").is_ok());
    }

    #[test]
    fn stop_for_connection_signals_the_running_job_and_is_a_no_op_otherwise() {
        let jobs = JobManager::default();
        // No job running: not an error.
        assert!(jobs.stop_for_connection("conn-1").is_ok());

        let (id, slot) = jobs.register("conn-1").unwrap();
        assert!(jobs.stop_for_connection("conn-1").is_ok());
        assert_eq!(slot.lock().unwrap().take(), Some(Control::Stop));
        let _ = id;
    }

    #[test]
    fn removing_a_job_frees_its_connection_slot() {
        let jobs = JobManager::default();
        let (id, _slot) = jobs.register("conn-1").unwrap();
        jobs.remove(&id);
        // stop_for_connection on a now-empty connection is a no-op, not an error.
        assert!(jobs.stop_for_connection("conn-1").is_ok());
        assert!(jobs.register("conn-1").is_ok());
    }
}
