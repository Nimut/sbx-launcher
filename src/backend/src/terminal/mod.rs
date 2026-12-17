#[cfg(any(windows, test))]
mod windows;

use crate::{models::{Result, valid_name}, error::{AppError, ErrorCode}};
use std::path::Path;
#[cfg(any(windows, target_os = "linux", target_os = "macos"))]
use crate::paths;
#[cfg(any(target_os = "linux", target_os = "macos"))]
use std::process::Command;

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
        #[cfg(windows)] {
            // Fixed commands and validated names only. No project paths, no arbitrary shell strings.
            windows::launch(executable, name, &args, &paths::data_dir()?)
        }
        #[cfg(target_os = "linux")]
        {
            let dir = paths::data_dir()?;
            let terminals = [
                ("gnome-terminal", "--"),
                ("kgx", "--"),
                ("konsole", "-e"),
                ("xfce4-terminal", "-x"),
                ("xterm", "-e"),
            ];
            for (terminal, flag) in terminals {
                match Command::new(terminal).arg(flag).arg(executable).args(&args).current_dir(&dir).spawn() {
                    Ok(_) => return Ok(()),
                    Err(error) if error.kind() == std::io::ErrorKind::NotFound => continue,
                    Err(error) => return Err(AppError::new(ErrorCode::TerminalStartFailed, format!("Terminalstart mit {terminal} fehlgeschlagen: {error}"))),
                }
            }
            Err(AppError::new(ErrorCode::TerminalUnavailable, "Kein unterstütztes Terminal gefunden (GNOME Terminal, GNOME Console, Konsole, Xfce Terminal oder xterm)."))
        }
        #[cfg(target_os = "macos")]
        {
            const OPEN_TERMINAL: &str = r#"
on run argv
    set commandLine to "cd " & quoted form of (item 1 of argv) & " &&"
    repeat with commandPart in (rest of argv)
        set commandLine to commandLine & " " & quoted form of (contents of commandPart)
    end repeat
    tell application id "com.apple.Terminal"
        activate
        do script commandLine
    end tell
end run
"#;
            let output = Command::new("/usr/bin/osascript")
                .args(["-e", OPEN_TERMINAL, "--"])
                .arg(paths::data_dir()?)
                .arg(executable)
                .args(args)
                .output()
                .map_err(|error| AppError::new(ErrorCode::TerminalStartFailed, format!("Terminalstart fehlgeschlagen: {error}")))?;
            if !output.status.success() {
                return Err(AppError::new(ErrorCode::TerminalStartFailed, format!("Terminalstart fehlgeschlagen: {}", String::from_utf8_lossy(&output.stderr).trim())));
            }
            Ok(())
        }
        #[cfg(not(any(windows, target_os = "linux", target_os = "macos")))]
        {
            let _ = (args, executable);
            Err(AppError::new(ErrorCode::UnsupportedPlatform, "Terminalstart ist auf diesem System nicht verfügbar."))
        }
    }
}
