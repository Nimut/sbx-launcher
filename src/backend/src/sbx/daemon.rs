use crate::error::{AppError, ErrorCode, Result};
use serde::Deserialize;

#[derive(Deserialize)]
struct DaemonStatus {
    status: String,
}

pub(super) fn require_running(query: impl FnOnce(&[&str]) -> Result<String>) -> Result<()> {
    // A stopped daemon also returns exit code 0.
    let output = query(&["daemon", "status", "--json"])
        .map_err(|error| AppError::new(ErrorCode::SbxDaemonStatusUnknown, error.message))?;
    let info: DaemonStatus = serde_json::from_str(&output)
        .map_err(|error| AppError::new(ErrorCode::SbxDaemonStatusUnknown, error.to_string()))?;
    match info.status.as_str() {
        "running" => Ok(()),
        "stopped" => Err(AppError::new(ErrorCode::SbxDaemonStopped, "sbx daemon status: stopped")),
        status => Err(AppError::new(ErrorCode::SbxDaemonStatusUnknown, format!("sbx daemon status: {status}"))),
    }
}
