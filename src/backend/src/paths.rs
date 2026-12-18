use crate::error::{AppError, ErrorCode, Result};
use std::{fs, path::PathBuf};

pub fn data_dir_path() -> Result<PathBuf> {
    #[cfg(windows)]
    let base = std::env::var_os("LOCALAPPDATA");
    #[cfg(target_os = "macos")]
    let base = std::env::var_os("HOME").map(|home| PathBuf::from(home).join("Library/Application Support").into_os_string());
    #[cfg(not(any(windows, target_os = "macos")))]
    let base = std::env::var_os("XDG_DATA_HOME").or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".local/share").into_os_string()));
    let base = base.ok_or_else(|| AppError::new(ErrorCode::DataDirectoryUnavailable, "Benutzer-Datenverzeichnis nicht gefunden"))?;
    Ok(PathBuf::from(base).join("SBX-Launcher"))
}

pub fn data_dir() -> Result<PathBuf> {
    let dir = data_dir_path()?;
    fs::create_dir_all(&dir).map_err(|e| AppError::new(ErrorCode::DataDirectoryUnavailable, e.to_string()))?;
    Ok(dir)
}
