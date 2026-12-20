//! GRBL streaming protocol (C-08, T-12): character-counting streamer, commands that run it
//! against an open connection, and an in-memory fake device for testing without hardware.

pub mod commands;
#[cfg(test)]
pub mod fake;
pub mod protocol;

pub use commands::JobManager;
