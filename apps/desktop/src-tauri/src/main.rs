// Prevents an extra console window on Windows in release. Do not remove.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // `altmachine --self-check` prints the health report as JSON and exits (used by `pnpm staging` and CI).
    if std::env::args().any(|a| a == "--self-check") {
        std::process::exit(altmachine_lib::self_check());
    }
    altmachine_lib::run()
}
