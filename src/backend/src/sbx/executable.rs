use crate::error::{AppError, ErrorCode, Result};

#[cfg(windows)]
pub(super) fn resolve() -> Result<std::path::PathBuf> {
    let path = std::env::var_os("PATH").unwrap_or_default();
    std::env::split_paths(&path).filter(|dir| !dir.as_os_str().is_empty())
        .filter_map(|dir| std::path::absolute(dir.join("sbx.exe")).ok())
        .find(|path| path.metadata().is_ok_and(|info| info.is_file()))
        .ok_or_else(|| AppError::new(ErrorCode::SbxUnavailable, "sbx wurde nicht gefunden (Installation/PATH prüfen)."))
}

#[cfg(not(windows))]
pub(super) fn resolve() -> Result<std::path::PathBuf> {
    use std::{env, os::unix::fs::PermissionsExt};

    let path = env::var_os("PATH").unwrap_or_default();
    let mut directories: Vec<_> = env::split_paths(&path).filter(|dir| !dir.as_os_str().is_empty()).collect();
    #[cfg(target_os = "macos")]
    {
        // Apps started from Finder do not inherit the login shell's PATH.
        directories.extend(["/opt/homebrew/bin", "/usr/local/bin"].map(std::path::PathBuf::from));
    }
    #[cfg(target_os = "linux")]
    if let Some(home) = env::var_os("HOME") {
        directories.push(std::path::PathBuf::from(home).join(".local/bin"));
    }

    directories.into_iter()
        .filter_map(|dir| std::path::absolute(dir.join("sbx")).ok())
        .find(|path| path.metadata().is_ok_and(|info| info.is_file() && info.permissions().mode() & 0o111 != 0))
        .ok_or_else(|| AppError::new(ErrorCode::SbxUnavailable, "sbx wurde nicht gefunden (Installation/PATH prüfen)."))
}
