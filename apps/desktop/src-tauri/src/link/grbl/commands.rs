//! Tauri commands that run a GRBL job to completion on a background thread (C-08, T-12).
//! Progress is pushed to the frontend as `grbl-job-event` events; hold/resume/stop/status set a
//! shared control slot that the streaming thread checks every loop iteration, so they reach the
//! wire on the next tick rather than waiting for the job to finish (ARCHITECTURE.md's "realtime
//! commands always reachable" requirement).

use std::collections::HashMap;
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

/// Registry of running jobs, keyed by job id, so hold/resume/stop/status can reach the right
/// background thread. Entries are removed once the job reaches a terminal state.
#[derive(Default)]
pub struct JobManager {
    inner: Mutex<Jobs>,
}

#[derive(Default)]
struct Jobs {
    next_id: u64,
    control: HashMap<String, ControlSlot>,
}

impl JobManager {
    fn register(&self) -> Result<(String, ControlSlot), String> {
        let mut inner = self
            .inner
            .lock()
            .map_err(|_| "Job registry is poisoned".to_string())?;
        inner.next_id += 1;
        let id = format!("job-{}", inner.next_id);
        let slot: ControlSlot = Arc::new(Mutex::new(None));
        inner.control.insert(id.clone(), slot.clone());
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

    fn remove(&self, id: &str) {
        if let Ok(mut inner) = self.inner.lock() {
            inner.control.remove(id);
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
/// runs on its own thread, holding that connection's transport lock for the whole job (only one
/// job may run per connection at a time). Progress arrives via `grbl-job-event` events.
#[tauri::command]
pub fn start_job(
    connection_id: String,
    lines: Vec<String>,
    app: AppHandle,
    connections: State<'_, ConnectionManager>,
    jobs: State<'_, JobManager>,
) -> Result<String, String> {
    let transport = connections.handle(&connection_id)?;
    let (job_id, control) = jobs.register()?;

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
                let _ = stream(
                    &mut **guard,
                    &lines,
                    StreamConfig::default(),
                    || control.lock().ok().and_then(|mut c| c.take()),
                    |event| emit(&thread_app, event),
                );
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
        let (id, _slot) = jobs.register().unwrap();
        assert_eq!(jobs.running(), vec![id.clone()]);
        assert!(jobs.set_control(&id, Control::Stop).is_ok());
        jobs.remove(&id);
        assert!(jobs.running().is_empty());
        assert!(jobs.set_control(&id, Control::Stop).is_err());
    }

    #[test]
    fn control_slot_delivers_the_latest_request() {
        let jobs = JobManager::default();
        let (id, slot) = jobs.register().unwrap();
        jobs.set_control(&id, Control::Hold).unwrap();
        assert_eq!(slot.lock().unwrap().take(), Some(Control::Hold));
        // Taking clears the slot until the next set_control.
        assert_eq!(*slot.lock().unwrap(), None);
    }
}
