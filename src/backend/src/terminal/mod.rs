#[cfg(any(target_os = "linux", test))]
mod linux;
#[cfg(any(target_os = "macos", test))]
mod macos;
#[cfg(any(windows, test))]
mod windows;

#[cfg(target_os = "linux")]
use linux as platform;
#[cfg(target_os = "macos")]
use macos as platform;
#[cfg(windows)]
use windows as platform;

use crate::{models::{Result, valid_name}, error::{AppError, ErrorCode}};
use std::path::Path;

#[derive(Clone, Copy)]
pub enum Action { Start, Shell }
impl Action {
    pub fn args(self, name: &str) -> Result<Vec<String>> {
        if !valid_name(name) { return Err(AppError::new(ErrorCode::InvalidSandboxName, "Ungültiger Sandbox-Name")); }
        Ok(match self {
            Self::Start => vec!["run".into(), "--name".into(), name.into()],
            Self::Shell => vec!["exec".into(), "-it".into(), name.into(), "bash".into()],
        })
    }
    pub fn launch(self, executable: &Path, name: &str) -> Result<()> {
        let args = self.args(name)?;
        #[cfg(any(windows, target_os = "linux", target_os = "macos"))]
        {
            // Fixed commands and validated names only. No project paths, no arbitrary shell strings.
            platform::launch(executable, name, &args, &crate::paths::data_dir()?)
        }
        #[cfg(not(any(windows, target_os = "linux", target_os = "macos")))]
        {
            let _ = (args, executable);
            Err(AppError::new(ErrorCode::UnsupportedPlatform, "Terminalstart ist auf diesem System nicht verfügbar."))
        }
    }
}
