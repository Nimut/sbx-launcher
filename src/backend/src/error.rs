use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ErrorCode {
    SbxUnavailable,
    SbxVersionUnsupported,
    SbxVersionUnknown,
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
    UnsupportedPlatform,
    ClipboardWriteFailed,
    WindowThemeFailed,
    GroupNameConflict,
    Internal,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct AppError {
    pub code: ErrorCode,
    #[serde(default)]
    pub message: String,
}

pub type Result<T> = std::result::Result<T, AppError>;

impl AppError {
    pub fn new(code: ErrorCode, message: impl Into<String>) -> Self {
        Self { code, message: message.into() }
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
