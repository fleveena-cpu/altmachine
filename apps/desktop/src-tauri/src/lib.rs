//! AltMachine backend. Owns everything that touches the OS: profiles, machine link, logs.
//! The UI talks to it only through the typed commands below (docs/ARCHITECTURE.md, Interfaces).

mod health;
mod link;
mod logging;
mod paths;
mod profiles;

struct AppState {
    run_id: String,
}

#[tauri::command]
fn health(state: tauri::State<'_, AppState>) -> health::Health {
    let report = health::check(&paths::log_dir(), &state.run_id);
    tracing::info!(status = %report.status, "health check");
    report
}

#[tauri::command]
fn log_frontend_error(message: String) {
    let message: String = message.chars().take(2000).collect();
    tracing::error!(target: "ui", %message, "frontend error");
}

/// Run the health check without a window. Exit code 0 when healthy, 1 otherwise.
pub fn self_check() -> i32 {
    let report = health::check(&paths::log_dir(), &logging::run_id());
    println!(
        "{}",
        serde_json::to_string_pretty(&report).unwrap_or_default()
    );
    if report.status == "ok" { 0 } else { 1 }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let log_dir = paths::log_dir();
    let run_id = logging::run_id();
    let _guard = logging::init(&log_dir);
    logging::install_panic_hook(log_dir, run_id.clone());
    tracing::info!(run_id = %run_id, version = env!("CARGO_PKG_VERSION"), "starting");

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(AppState { run_id })
        .manage(link::ConnectionManager::default())
        .manage(link::grbl::JobManager::default())
        .invoke_handler(tauri::generate_handler![
            health,
            log_frontend_error,
            profiles::list_machine_profiles,
            profiles::list_plotter_profiles,
            profiles::list_laser_profiles,
            profiles::list_cnc_profiles,
            profiles::save_machine_profile,
            profiles::save_plotter_profile,
            profiles::save_laser_profile,
            profiles::save_cnc_profile,
            profiles::delete_machine_profile,
            profiles::delete_plotter_profile,
            profiles::delete_laser_profile,
            profiles::delete_cnc_profile,
            profiles::validate_machine_profile,
            profiles::validate_plotter_profile,
            profiles::validate_laser_profile,
            profiles::validate_cnc_profile,
            link::list_ports,
            link::connect,
            link::disconnect,
            link::send_line,
            link::save::save_gcode,
            link::grbl::commands::start_job,
            link::grbl::commands::hold_job,
            link::grbl::commands::resume_job,
            link::grbl::commands::stop_job,
            link::grbl::commands::query_job_status,
        ])
        .run(tauri::generate_context!())
        .expect("error while running AltMachine");
}
