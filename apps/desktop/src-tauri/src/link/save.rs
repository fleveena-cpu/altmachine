//! Save G-code to a user-chosen path (R-09). The native "choose where" dialog is wired in T-13;
//! this command validates the destination and writes it. Only `.gcode`/`.nc` files are written.

use std::path::PathBuf;

/// Maximum G-code size accepted for a single save (safety bound on an untrusted size).
const MAX_GCODE_BYTES: usize = 64 * 1024 * 1024;

/// Validate a save destination: non-empty, `.gcode`/`.nc` extension, existing parent folder.
pub fn validate_gcode_path(path: &str) -> Result<PathBuf, String> {
    if path.trim().is_empty() {
        return Err("No file path provided".to_string());
    }
    let p = PathBuf::from(path);

    let ext = p
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase());
    match ext.as_deref() {
        Some("gcode") | Some("nc") => {}
        _ => return Err("The file name must end in .gcode or .nc".to_string()),
    }

    match p.parent() {
        Some(parent) if !parent.as_os_str().is_empty() && !parent.is_dir() => {
            return Err(format!("Folder does not exist: {}", parent.display()));
        }
        _ => {}
    }
    Ok(p)
}

/// Write G-code to a user-chosen `.gcode`/`.nc` file.
#[tauri::command]
pub fn save_gcode(path: String, contents: String) -> Result<(), String> {
    if contents.len() > MAX_GCODE_BYTES {
        return Err("G-code is too large to save".to_string());
    }
    let target = validate_gcode_path(&path)?;
    std::fs::write(&target, contents)
        .map_err(|e| format!("Failed to write {}: {e}", target.display()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_empty_path() {
        assert!(validate_gcode_path("").is_err());
        assert!(validate_gcode_path("   ").is_err());
    }

    #[test]
    fn rejects_wrong_extension() {
        let dir = std::env::temp_dir();
        assert!(validate_gcode_path(&dir.join("job.txt").to_string_lossy()).is_err());
        assert!(validate_gcode_path(&dir.join("job").to_string_lossy()).is_err());
    }

    #[test]
    fn accepts_gcode_and_nc_in_an_existing_folder() {
        let dir = std::env::temp_dir();
        assert!(validate_gcode_path(&dir.join("job.gcode").to_string_lossy()).is_ok());
        assert!(validate_gcode_path(&dir.join("job.nc").to_string_lossy()).is_ok());
        assert!(validate_gcode_path(&dir.join("JOB.GCODE").to_string_lossy()).is_ok());
    }

    #[test]
    fn rejects_missing_parent_folder() {
        let bogus = std::env::temp_dir()
            .join("no-such-dir-xyz")
            .join("job.gcode");
        assert!(validate_gcode_path(&bogus.to_string_lossy()).is_err());
    }

    #[test]
    fn writes_the_file() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("out.gcode");
        save_gcode(
            path.to_string_lossy().to_string(),
            "G21 G90\nM5\n".to_string(),
        )
        .unwrap();
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "G21 G90\nM5\n");
    }

    #[test]
    fn rejects_oversized_contents() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("big.gcode").to_string_lossy().to_string();
        let huge = "G".repeat(MAX_GCODE_BYTES + 1);
        assert!(save_gcode(path, huge).is_err());
    }
}
