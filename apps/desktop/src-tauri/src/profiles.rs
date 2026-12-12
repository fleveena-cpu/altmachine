//! Profile store: load, save, validate machine and plotter process profiles as JSON (C-05).

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

use crate::paths;

/// Work area dimensions in mm.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct WorkArea {
    pub width: f64,
    pub height: f64,
}

/// Machine profile: machine configuration and work area.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MachineProfile {
    pub id: String,
    pub name: String,
    #[serde(rename = "type")]
    pub machine_type: String, // "plotter", "laser", "cnc"
    pub controller: String, // "grbl"
    #[serde(rename = "workArea")]
    pub work_area: WorkArea,
    #[serde(rename = "maxFeed")]
    pub max_feed: f64, // mm/min
    pub connection: ConnectionConfig,
}

/// Connection configuration for a machine.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConnectionConfig {
    #[serde(rename = "type")]
    pub conn_type: String, // "serial" or "tcp"
    #[serde(skip_serializing_if = "Option::is_none")]
    pub port: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[serde(rename = "baudRate")]
    pub baud_rate: Option<u32>,
}

/// Plotter process profile: pen control and feed settings.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlotterProcessProfile {
    pub id: String,
    #[serde(rename = "machineProfileId")]
    pub machine_profile_id: String,
    pub name: String,
    #[serde(rename = "penControl")]
    pub pen_control: String, // "z-axis" or "servo"
    #[serde(rename = "penUp")]
    pub pen_up: f64,
    #[serde(rename = "penDown")]
    pub pen_down: f64,
    #[serde(rename = "dwellMs")]
    pub dwell_ms: i32,
    #[serde(rename = "drawFeed")]
    pub draw_feed: f64,
    #[serde(rename = "travelFeed")]
    pub travel_feed: f64,
}

/// Profile validation error.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProfileValidationError {
    pub field: String,
    pub message: String,
}

pub fn profiles_dir() -> PathBuf {
    paths::data_local_dir()
        .join(paths::IDENTIFIER)
        .join("profiles")
}

/// List all machine profiles from the profiles directory.
#[tauri::command]
pub fn list_machine_profiles() -> Result<Vec<MachineProfile>, String> {
    let dir = profiles_dir();
    if !dir.exists() {
        return Ok(Vec::new());
    }

    let mut profiles = Vec::new();
    for entry in fs::read_dir(&dir).map_err(|e| format!("Failed to read profiles dir: {}", e))? {
        let entry = entry.map_err(|e| format!("Failed to read entry: {}", e))?;
        let path = entry.path();
        if path.extension().map_or(false, |ext| ext == "json")
            && path
                .file_stem()
                .map_or(false, |stem| stem.to_string_lossy().starts_with("machine-"))
        {
            if let Ok(content) = fs::read_to_string(&path) {
                match serde_json::from_str::<MachineProfile>(&content) {
                    Ok(profile) => profiles.push(profile),
                    Err(e) => tracing::warn!("Failed to parse profile {}: {}", path.display(), e),
                }
            }
        }
    }
    Ok(profiles)
}

/// List all plotter process profiles for a given machine profile.
#[tauri::command]
pub fn list_plotter_profiles(machine_id: String) -> Result<Vec<PlotterProcessProfile>, String> {
    let dir = profiles_dir();
    if !dir.exists() {
        return Ok(Vec::new());
    }

    let mut profiles = Vec::new();
    for entry in fs::read_dir(&dir).map_err(|e| format!("Failed to read profiles dir: {}", e))? {
        let entry = entry.map_err(|e| format!("Failed to read entry: {}", e))?;
        let path = entry.path();
        if path.extension().map_or(false, |ext| ext == "json")
            && path
                .file_stem()
                .map_or(false, |stem| stem.to_string_lossy().starts_with("process-"))
        {
            if let Ok(content) = fs::read_to_string(&path) {
                match serde_json::from_str::<PlotterProcessProfile>(&content) {
                    Ok(profile) => {
                        if profile.machine_profile_id == machine_id {
                            profiles.push(profile);
                        }
                    }
                    Err(e) => tracing::warn!("Failed to parse profile {}: {}", path.display(), e),
                }
            }
        }
    }
    Ok(profiles)
}

/// Save a machine profile.
#[tauri::command]
pub fn save_machine_profile(profile: MachineProfile) -> Result<MachineProfile, String> {
    validate_machine_profile_internal(&profile)?;

    let dir = profiles_dir();
    fs::create_dir_all(&dir).map_err(|e| format!("Failed to create profiles dir: {}", e))?;

    let path = dir.join(format!("machine-{}.json", profile.id));
    let json = serde_json::to_string_pretty(&profile)
        .map_err(|e| format!("Failed to serialize profile: {}", e))?;
    fs::write(&path, json).map_err(|e| format!("Failed to write profile: {}", e))?;

    Ok(profile)
}

/// Save a plotter process profile.
#[tauri::command]
pub fn save_plotter_profile(
    profile: PlotterProcessProfile,
) -> Result<PlotterProcessProfile, String> {
    validate_plotter_profile_internal(&profile)?;

    let dir = profiles_dir();
    fs::create_dir_all(&dir).map_err(|e| format!("Failed to create profiles dir: {}", e))?;

    let path = dir.join(format!("process-{}.json", profile.id));
    let json = serde_json::to_string_pretty(&profile)
        .map_err(|e| format!("Failed to serialize profile: {}", e))?;
    fs::write(&path, json).map_err(|e| format!("Failed to write profile: {}", e))?;

    Ok(profile)
}

/// Delete a machine profile.
#[tauri::command]
pub fn delete_machine_profile(profile_id: String) -> Result<(), String> {
    validate_profile_id(&profile_id)?;
    let dir = profiles_dir();
    let path = dir.join(format!("machine-{}.json", profile_id));
    if path.exists() {
        fs::remove_file(&path).map_err(|e| format!("Failed to delete profile: {}", e))?;
    }
    Ok(())
}

/// Delete a plotter process profile.
#[tauri::command]
pub fn delete_plotter_profile(profile_id: String) -> Result<(), String> {
    validate_profile_id(&profile_id)?;
    let dir = profiles_dir();
    let path = dir.join(format!("process-{}.json", profile_id));
    if path.exists() {
        fs::remove_file(&path).map_err(|e| format!("Failed to delete profile: {}", e))?;
    }
    Ok(())
}

/// Validate that a profile ID is safe for use in file paths.
/// Rejects path-traversal attempts and enforces a strict character set.
fn validate_profile_id(id: &str) -> Result<(), String> {
    if id.is_empty() || id.len() > 64 {
        return Err("Profile ID must be 1-64 characters".to_string());
    }
    // Only allow alphanumeric, hyphen, underscore (UUID/timestamp-safe format)
    if !id
        .chars()
        .all(|c| c.is_alphanumeric() || c == '-' || c == '_')
    {
        return Err(
            "Profile ID can only contain alphanumeric characters, hyphens, and underscores"
                .to_string(),
        );
    }
    // Explicitly reject path-traversal patterns
    if id.contains("..")
        || id.contains("/")
        || id.contains("\\")
        || id.contains(":")
        || id.contains(".")
    {
        return Err("Profile ID contains invalid characters".to_string());
    }
    Ok(())
}

fn validate_machine_profile_internal(profile: &MachineProfile) -> Result<(), String> {
    let mut errors = Vec::new();

    // Validate ID format first (security-critical)
    if let Err(e) = validate_profile_id(&profile.id) {
        return Err(e);
    }

    if profile.name.trim().is_empty() {
        errors.push(ProfileValidationError {
            field: "name".to_string(),
            message: "Profile name is required".to_string(),
        });
    }

    if profile.work_area.width <= 0.0 {
        errors.push(ProfileValidationError {
            field: "workArea".to_string(),
            message: "Work area width must be positive".to_string(),
        });
    }

    if profile.work_area.height <= 0.0 {
        errors.push(ProfileValidationError {
            field: "workArea".to_string(),
            message: "Work area height must be positive".to_string(),
        });
    }

    if profile.max_feed <= 0.0 {
        errors.push(ProfileValidationError {
            field: "maxFeed".to_string(),
            message: "Max feed must be positive".to_string(),
        });
    }

    if !errors.is_empty() {
        return Err(serde_json::to_string(&errors).unwrap_or_default());
    }

    Ok(())
}

/// Validate a machine profile and return errors.
#[tauri::command]
pub fn validate_machine_profile(profile: MachineProfile) -> Result<(), String> {
    validate_machine_profile_internal(&profile)
}

fn validate_plotter_profile_internal(profile: &PlotterProcessProfile) -> Result<(), String> {
    // Validate ID format first (security-critical)
    if let Err(e) = validate_profile_id(&profile.id) {
        return Err(e);
    }

    let mut errors = Vec::new();

    if profile.name.trim().is_empty() {
        errors.push(ProfileValidationError {
            field: "name".to_string(),
            message: "Profile name is required".to_string(),
        });
    }

    if profile.draw_feed <= 0.0 {
        errors.push(ProfileValidationError {
            field: "drawFeed".to_string(),
            message: "Draw feed must be positive".to_string(),
        });
    }

    if profile.travel_feed <= 0.0 {
        errors.push(ProfileValidationError {
            field: "travelFeed".to_string(),
            message: "Travel feed must be positive".to_string(),
        });
    }

    if profile.dwell_ms < 0 {
        errors.push(ProfileValidationError {
            field: "dwellMs".to_string(),
            message: "Dwell must not be negative".to_string(),
        });
    }

    if !errors.is_empty() {
        return Err(serde_json::to_string(&errors).unwrap_or_default());
    }

    Ok(())
}

/// Validate a plotter process profile and return errors.
#[tauri::command]
pub fn validate_plotter_profile(profile: PlotterProcessProfile) -> Result<(), String> {
    validate_plotter_profile_internal(&profile)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_validate_machine_profile_valid() {
        let profile = MachineProfile {
            id: "m1".to_string(),
            name: "Test".to_string(),
            machine_type: "plotter".to_string(),
            controller: "grbl".to_string(),
            work_area: WorkArea {
                width: 100.0,
                height: 100.0,
            },
            max_feed: 1000.0,
            connection: ConnectionConfig {
                conn_type: "serial".to_string(),
                port: Some("/dev/ttyUSB0".to_string()),
                baud_rate: Some(115200),
            },
        };

        assert!(validate_machine_profile_internal(&profile).is_ok());
    }

    #[test]
    fn test_validate_machine_profile_negative_width() {
        let profile = MachineProfile {
            id: "m1".to_string(),
            name: "Test".to_string(),
            machine_type: "plotter".to_string(),
            controller: "grbl".to_string(),
            work_area: WorkArea {
                width: -100.0,
                height: 100.0,
            },
            max_feed: 1000.0,
            connection: ConnectionConfig {
                conn_type: "serial".to_string(),
                port: Some("/dev/ttyUSB0".to_string()),
                baud_rate: Some(115200),
            },
        };

        let result = validate_machine_profile_internal(&profile);
        assert!(result.is_err());
    }

    #[test]
    fn test_validate_plotter_profile_zero_feed() {
        let profile = PlotterProcessProfile {
            id: "p1".to_string(),
            machine_profile_id: "m1".to_string(),
            name: "Test".to_string(),
            pen_control: "z-axis".to_string(),
            pen_up: 5.0,
            pen_down: 0.0,
            dwell_ms: 100,
            draw_feed: 0.0, // Invalid
            travel_feed: 500.0,
        };

        let result = validate_plotter_profile_internal(&profile);
        assert!(result.is_err());
    }
}
