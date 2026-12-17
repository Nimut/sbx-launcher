use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ErrorCode {
    SbxUnavailable,
    SbxVersionUnsupported,
    SbxVersionUnknown,
    SbxDaemonStopped,
    SbxDaemonStatusUnknown,
    DockerUnavailable,
    CommandTimeout,
    InvalidResponse,
    CommandFailed,
    PreferencesRead,
    PreferencesInvalid,
    PreferencesWrite,
    DataDirectoryUnavailable,
    ValidationFailed,
    InvalidSandboxName,
    InvalidAction,
    SandboxMissing,
    TerminalUnavailable,
    TerminalStartFailed,
    ClipboardWriteFailed,
    WindowThemeFailed,
    WindowShowFailed,
    StartupTimeout,
    GroupNameConflict,
    Internal,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct AppError {
    pub code: ErrorCode,
    #[serde(default)]
    pub message: String,
    #[serde(default, rename = "sbxPath", skip_serializing_if = "Option::is_none")]
    pub sbx_path: Option<String>,
}

pub type Result<T> = std::result::Result<T, AppError>;

impl AppError {
    pub fn new(code: ErrorCode, message: impl Into<String>) -> Self {
        Self { code, message: message.into(), sbx_path: None }
    }
    pub fn with_sbx_path(mut self, executable: &std::path::Path) -> Self {
        self.sbx_path = Some(executable.to_string_lossy().into_owned());
        self
    }
    pub fn internal(message: impl Into<String>) -> Self {
        Self::new(ErrorCode::Internal, message)
    }
    pub fn invalid_response(message: impl Into<String>) -> Self {
        Self::new(ErrorCode::InvalidResponse, message)
    }
    pub fn validation(message: impl Into<String>) -> Self {
        Self::new(ErrorCode::ValidationFailed, message)
    }
}

impl std::fmt::Display for AppError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str(&self.message)
    }
}

impl std::error::Error for AppError {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn optional_sbx_path_survives_error_serialization_without_changing_the_code() {
        let fixtures: serde_json::Value = serde_json::from_str(include_str!("../../frontend/tests/ui/fixtures.json")).unwrap();
        for path in fixtures["variants"]["sbxPaths"].as_object().unwrap().values() {
            let path = path.as_str().unwrap();
            let error = AppError::new(ErrorCode::CommandTimeout, "Diagnostic").with_sbx_path(std::path::Path::new(path));
            let json = serde_json::to_value(&error).unwrap();
            assert_eq!(json["sbxPath"], path);
            let decoded: AppError = serde_json::from_value(json).unwrap();
            assert_eq!(decoded.code, ErrorCode::CommandTimeout);
            assert_eq!(decoded.sbx_path.as_deref(), Some(path));
        }
        let legacy: AppError = serde_json::from_str(r#"{"code":"SBX_UNAVAILABLE","message":"Diagnostic"}"#).unwrap();
        assert!(legacy.sbx_path.is_none());
        assert!(serde_json::to_value(legacy).unwrap().get("sbxPath").is_none());
    }
}
