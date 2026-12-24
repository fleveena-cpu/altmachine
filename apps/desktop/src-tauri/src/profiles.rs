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

/// Laser process profile: cut power and feed settings (R-11).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LaserProcessProfile {
    pub id: String,
    #[serde(rename = "machineProfileId")]
    pub machine_profile_id: String,
    pub name: String,
    #[serde(rename = "cutPower")]
    pub cut_power: f64, // 0-100%
    #[serde(rename = "cutFeed")]
    pub cut_feed: f64,
    #[serde(rename = "travelFeed")]
    pub travel_feed: f64,
    #[serde(rename = "dwellMs")]
    pub dwell_ms: i32,
}

/// CNC process profile: spindle, retract/plunge heights and feed settings (R-11).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CncProcessProfile {
    pub id: String,
    #[serde(rename = "machineProfileId")]
    pub machine_profile_id: String,
    pub name: String,
    #[serde(rename = "spindleSpeed")]
    pub spindle_speed: f64, // RPM
    #[serde(rename = "retractHeight")]
    pub retract_height: f64, // mm
    #[serde(rename = "cutDepth")]
    pub cut_depth: f64, // mm
    #[serde(rename = "plungeFeed")]
    pub plunge_feed: f64,
    #[serde(rename = "cutFeed")]
    pub cut_feed: f64,
    #[serde(rename = "travelFeed")]
    pub travel_feed: f64,
    #[serde(rename = "dwellMs")]
    pub dwell_ms: i32,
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
        if path.extension().is_some_and(|ext| ext == "json")
            && path
                .file_stem()
                .is_some_and(|stem| stem.to_string_lossy().starts_with("machine-"))
            && let Ok(content) = fs::read_to_string(&path)
        {
            match serde_json::from_str::<MachineProfile>(&content) {
                Ok(profile) => profiles.push(profile),
                Err(e) => tracing::warn!("Failed to parse profile {}: {}", path.display(), e),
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
        if path.extension().is_some_and(|ext| ext == "json")
            && path
                .file_stem()
                .is_some_and(|stem| stem.to_string_lossy().starts_with("process-"))
            && let Ok(content) = fs::read_to_string(&path)
        {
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
    Ok(profiles)
}

/// List all laser process profiles for a given machine profile.
#[tauri::command]
pub fn list_laser_profiles(machine_id: String) -> Result<Vec<LaserProcessProfile>, String> {
    let dir = profiles_dir();
    if !dir.exists() {
        return Ok(Vec::new());
    }

    let mut profiles = Vec::new();
    for entry in fs::read_dir(&dir).map_err(|e| format!("Failed to read profiles dir: {}", e))? {
        let entry = entry.map_err(|e| format!("Failed to read entry: {}", e))?;
        let path = entry.path();
        if path.extension().is_some_and(|ext| ext == "json")
            && path
                .file_stem()
                .is_some_and(|stem| stem.to_string_lossy().starts_with("laser-process-"))
            && let Ok(content) = fs::read_to_string(&path)
        {
            match serde_json::from_str::<LaserProcessProfile>(&content) {
                Ok(profile) => {
                    if profile.machine_profile_id == machine_id {
                        profiles.push(profile);
                    }
                }
                Err(e) => tracing::warn!("Failed to parse profile {}: {}", path.display(), e),
            }
        }
    }
    Ok(profiles)
}

/// List all CNC process profiles for a given machine profile.
#[tauri::command]
pub fn list_cnc_profiles(machine_id: String) -> Result<Vec<CncProcessProfile>, String> {
    let dir = profiles_dir();
    if !dir.exists() {
        return Ok(Vec::new());
    }

    let mut profiles = Vec::new();
    for entry in fs::read_dir(&dir).map_err(|e| format!("Failed to read profiles dir: {}", e))? {
        let entry = entry.map_err(|e| format!("Failed to read entry: {}", e))?;
        let path = entry.path();
        if path.extension().is_some_and(|ext| ext == "json")
            && path
                .file_stem()
                .is_some_and(|stem| stem.to_string_lossy().starts_with("cnc-process-"))
            && let Ok(content) = fs::read_to_string(&path)
        {
            match serde_json::from_str::<CncProcessProfile>(&content) {
                Ok(profile) => {
                    if profile.machine_profile_id == machine_id {
                        profiles.push(profile);
                    }
                }
                Err(e) => tracing::warn!("Failed to parse profile {}: {}", path.display(), e),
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

/// Save a laser process profile.
#[tauri::command]
pub fn save_laser_profile(profile: LaserProcessProfile) -> Result<LaserProcessProfile, String> {
    validate_laser_profile_internal(&profile)?;

    let dir = profiles_dir();
    fs::create_dir_all(&dir).map_err(|e| format!("Failed to create profiles dir: {}", e))?;

    let path = dir.join(format!("laser-process-{}.json", profile.id));
    let json = serde_json::to_string_pretty(&profile)
        .map_err(|e| format!("Failed to serialize profile: {}", e))?;
    fs::write(&path, json).map_err(|e| format!("Failed to write profile: {}", e))?;

    Ok(profile)
}

/// Save a CNC process profile.
#[tauri::command]
pub fn save_cnc_profile(profile: CncProcessProfile) -> Result<CncProcessProfile, String> {
    validate_cnc_profile_internal(&profile)?;

    let dir = profiles_dir();
    fs::create_dir_all(&dir).map_err(|e| format!("Failed to create profiles dir: {}", e))?;

    let path = dir.join(format!("cnc-process-{}.json", profile.id));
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

/// Delete a laser process profile.
#[tauri::command]
pub fn delete_laser_profile(profile_id: String) -> Result<(), String> {
    validate_profile_id(&profile_id)?;
    let dir = profiles_dir();
    let path = dir.join(format!("laser-process-{}.json", profile_id));
    if path.exists() {
        fs::remove_file(&path).map_err(|e| format!("Failed to delete profile: {}", e))?;
    }
    Ok(())
}

/// Delete a CNC process profile.
#[tauri::command]
pub fn delete_cnc_profile(profile_id: String) -> Result<(), String> {
    validate_profile_id(&profile_id)?;
    let dir = profiles_dir();
    let path = dir.join(format!("cnc-process-{}.json", profile_id));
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
    // Only allow ASCII alphanumeric, hyphen, underscore (UUID/timestamp-safe
    // format). ASCII-only avoids Unicode-confusable filenames and keeps
    // cross-platform behaviour consistent.
    if !id
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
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
    validate_profile_id(&profile.id)?;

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
    validate_profile_id(&profile.id)?;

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

fn validate_laser_profile_internal(profile: &LaserProcessProfile) -> Result<(), String> {
    // Validate ID format first (security-critical)
    validate_profile_id(&profile.id)?;

    let mut errors = Vec::new();

    if profile.name.trim().is_empty() {
        errors.push(ProfileValidationError {
            field: "name".to_string(),
            message: "Profile name is required".to_string(),
        });
    }

    if profile.cut_power <= 0.0 || profile.cut_power > 100.0 {
        errors.push(ProfileValidationError {
            field: "cutPower".to_string(),
            message: "Cut power must be between 0 and 100%".to_string(),
        });
    }

    if profile.cut_feed <= 0.0 {
        errors.push(ProfileValidationError {
            field: "cutFeed".to_string(),
            message: "Cut feed must be positive".to_string(),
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

/// Validate a laser process profile and return errors.
#[tauri::command]
pub fn validate_laser_profile(profile: LaserProcessProfile) -> Result<(), String> {
    validate_laser_profile_internal(&profile)
}

fn validate_cnc_profile_internal(profile: &CncProcessProfile) -> Result<(), String> {
    // Validate ID format first (security-critical)
    validate_profile_id(&profile.id)?;

    let mut errors = Vec::new();

    if profile.name.trim().is_empty() {
        errors.push(ProfileValidationError {
            field: "name".to_string(),
            message: "Profile name is required".to_string(),
        });
    }

    if profile.spindle_speed <= 0.0 {
        errors.push(ProfileValidationError {
            field: "spindleSpeed".to_string(),
            message: "Spindle speed must be positive".to_string(),
        });
    }

    if profile.retract_height <= profile.cut_depth {
        errors.push(ProfileValidationError {
            field: "retractHeight".to_string(),
            message: "Retract height must be above the cut depth".to_string(),
        });
    }

    if profile.plunge_feed <= 0.0 {
        errors.push(ProfileValidationError {
            field: "plungeFeed".to_string(),
            message: "Plunge feed must be positive".to_string(),
        });
    }

    if profile.cut_feed <= 0.0 {
        errors.push(ProfileValidationError {
            field: "cutFeed".to_string(),
            message: "Cut feed must be positive".to_string(),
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

/// Validate a CNC process profile and return errors.
#[tauri::command]
pub fn validate_cnc_profile(profile: CncProcessProfile) -> Result<(), String> {
    validate_cnc_profile_internal(&profile)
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

    #[test]
    fn test_validate_laser_profile_valid() {
        let profile = LaserProcessProfile {
            id: "p1".to_string(),
            machine_profile_id: "m1".to_string(),
            name: "Test".to_string(),
            cut_power: 50.0,
            cut_feed: 100.0,
            travel_feed: 500.0,
            dwell_ms: 0,
        };

        assert!(validate_laser_profile_internal(&profile).is_ok());
    }

    #[test]
    fn test_validate_laser_profile_power_out_of_range() {
        let profile = LaserProcessProfile {
            id: "p1".to_string(),
            machine_profile_id: "m1".to_string(),
            name: "Test".to_string(),
            cut_power: 150.0, // Invalid
            cut_feed: 100.0,
            travel_feed: 500.0,
            dwell_ms: 0,
        };

        let result = validate_laser_profile_internal(&profile);
        assert!(result.is_err());
    }

    #[test]
    fn test_validate_laser_profile_zero_feed() {
        let profile = LaserProcessProfile {
            id: "p1".to_string(),
            machine_profile_id: "m1".to_string(),
            name: "Test".to_string(),
            cut_power: 50.0,
            cut_feed: 0.0, // Invalid
            travel_feed: 500.0,
            dwell_ms: 0,
        };

        let result = validate_laser_profile_internal(&profile);
        assert!(result.is_err());
    }

    #[test]
    fn test_validate_cnc_profile_valid() {
        let profile = CncProcessProfile {
            id: "p1".to_string(),
            machine_profile_id: "m1".to_string(),
            name: "Test".to_string(),
            spindle_speed: 10000.0,
            retract_height: 5.0,
            cut_depth: -2.0,
            plunge_feed: 100.0,
            cut_feed: 500.0,
            travel_feed: 1500.0,
            dwell_ms: 0,
        };

        assert!(validate_cnc_profile_internal(&profile).is_ok());
    }

    #[test]
    fn test_validate_cnc_profile_retract_below_cut_depth() {
        let profile = CncProcessProfile {
            id: "p1".to_string(),
            machine_profile_id: "m1".to_string(),
            name: "Test".to_string(),
            spindle_speed: 10000.0,
            retract_height: -2.0, // Invalid: at the cut depth, not above it
            cut_depth: -2.0,
            plunge_feed: 100.0,
            cut_feed: 500.0,
            travel_feed: 1500.0,
            dwell_ms: 0,
        };

        let result = validate_cnc_profile_internal(&profile);
        assert!(result.is_err());
    }

    #[test]
    fn test_validate_cnc_profile_zero_spindle_speed() {
        let profile = CncProcessProfile {
            id: "p1".to_string(),
            machine_profile_id: "m1".to_string(),
            name: "Test".to_string(),
            spindle_speed: 0.0, // Invalid
            retract_height: 5.0,
            cut_depth: -2.0,
            plunge_feed: 100.0,
            cut_feed: 500.0,
            travel_feed: 1500.0,
            dwell_ms: 0,
        };

        let result = validate_cnc_profile_internal(&profile);
        assert!(result.is_err());
    }

    #[test]
    fn test_validate_profile_id_rejects_path_traversal() {
        // Each of these must be rejected so the id can never escape the
        // profiles directory when used in `format!("machine-{}.json", id)`.
        let bad_ids = [
            "..",
            "../../etc/passwd",
            "..\\..\\etc",
            "a/b",
            "a\\b",
            "a.b",
            "a:b",
            "foo.json",
            ".hidden",
        ];
        for id in bad_ids {
            assert!(
                validate_profile_id(id).is_err(),
                "expected id {:?} to be rejected",
                id
            );
        }
    }

    #[test]
    fn test_validate_profile_id_rejects_empty_and_too_long() {
        assert!(validate_profile_id("").is_err());
        let too_long = "a".repeat(65);
        assert!(validate_profile_id(&too_long).is_err());
    }

    #[test]
    fn test_validate_profile_id_rejects_non_ascii() {
        // Unicode letters/digits are alphanumeric but must be rejected to keep
        // filenames ASCII and non-confusable.
        assert!(validate_profile_id("ｆｕｌｌwidth").is_err());
        assert!(validate_profile_id("café").is_err());
    }

    #[test]
    fn test_validate_profile_id_accepts_valid() {
        assert!(validate_profile_id("machine-001").is_ok());
        assert!(validate_profile_id("550e8400-e29b-41d4-a716-446655440000").is_ok());
        assert!(validate_profile_id("my_plotter_2").is_ok());
        assert!(validate_profile_id(&"a".repeat(64)).is_ok());
    }
}
