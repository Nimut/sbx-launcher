use crate::{models::{Result, valid_name}, error::{AppError, ErrorCode}};
#[cfg(any(windows, target_os = "linux", target_os = "macos"))]
use crate::preferences::data_dir;
#[cfg(any(windows, target_os = "linux", target_os = "macos"))]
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
    pub fn text(self, name: &str) -> Result<String> { Ok(format!("sbx {}", self.args(name)?.join(" "))) }
    pub fn launch(self, name: &str) -> Result<()> {
        let args = self.args(name)?;
        #[cfg(windows)] {
            use std::os::windows::process::CommandExt;
            // Fixed commands and validated names only. No project paths, no arbitrary shell strings.
            let dir = data_dir()?;
            let mut wt = Command::new("wt.exe");
            wt.args(["new-tab", "--title", name, "sbx.exe"]).args(&args).current_dir(&dir);
            if wt.spawn().is_ok() { return Ok(()); }
            let mut fallback = Command::new("sbx.exe");
            fallback.args(&args).current_dir(dir).creation_flags(0x00000010);
            fallback.spawn().map(|_| ()).map_err(|e| AppError::new(ErrorCode::TerminalStartFailed, format!("Terminalstart fehlgeschlagen: {e}")))
        }
        #[cfg(target_os = "linux")]
        {
            let sbx = crate::sbx::sbx_executable()?;
            let dir = data_dir()?;
            let terminals = [
                ("gnome-terminal", "--"),
                ("kgx", "--"),
                ("konsole", "-e"),
                ("xfce4-terminal", "-x"),
                ("xterm", "-e"),
            ];
            for (terminal, flag) in terminals {
                match Command::new(terminal).arg(flag).arg(&sbx).args(&args).current_dir(&dir).spawn() {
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
                .arg(data_dir()?)
                .arg(crate::sbx::sbx_executable()?)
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
            let _ = args;
            Err(AppError::new(ErrorCode::UnsupportedPlatform, "Terminalstart ist auf diesem System nicht verfügbar."))
        }
    }
}

