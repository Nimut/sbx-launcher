use crate::{models::{Result, valid_name}, error::{AppError, ErrorCode}};
use std::path::Path;
#[cfg(any(windows, target_os = "linux", target_os = "macos"))]
use crate::paths;
#[cfg(any(windows, target_os = "linux", target_os = "macos"))]
use std::process::Command;

#[cfg(any(windows, test))]
fn launch_windows(executable: &Path, name: &str, args: &[String], directory: &Path,
    mut spawn: impl FnMut(&mut Command) -> std::io::Result<()>) -> Result<()> {
    let mut wt = Command::new("wt.exe");
    wt.args(["new-tab", "--title", name]).arg(executable).args(args).current_dir(directory);
    if spawn(&mut wt).is_ok() { return Ok(()); }
    let mut fallback = Command::new(executable);
    fallback.args(args).current_dir(directory);
    #[cfg(windows)] {
        use std::os::windows::process::CommandExt;
        fallback.creation_flags(0x00000010);
    }
    spawn(&mut fallback)
        .map_err(|error| AppError::new(ErrorCode::TerminalStartFailed, format!("Terminalstart fehlgeschlagen: {error}")))
}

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
    pub fn launch(self, executable: &Path, name: &str) -> Result<()> {
        let args = self.args(name)?;
        #[cfg(windows)] {
            // Fixed commands and validated names only. No project paths, no arbitrary shell strings.
            launch_windows(executable, name, &args, &paths::data_dir()?, |command| command.spawn().map(|_| ()))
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

#[cfg(test)]
mod tests {
    use super::*;
    use std::{ffi::OsString, io};

    #[test]
    fn windows_terminal_receives_the_checked_executable_as_a_single_argument() {
        let dir = tempfile::tempdir().unwrap();
        let executable = dir.path().join("SBX release 0.35").join("sbx.exe");
        for action in [Action::Start, Action::Shell] {
            let args = action.args("my-project").unwrap();
            let mut calls = 0;
            launch_windows(&executable, "my-project", &args, dir.path(), |command| {
                calls += 1;
                assert_eq!(command.get_program(), "wt.exe");
                let mut expected = vec![OsString::from("new-tab"), "--title".into(), "my-project".into(), executable.as_os_str().into()];
                expected.extend(args.iter().map(OsString::from));
                assert_eq!(command.get_args().collect::<Vec<_>>(), expected);
                assert_eq!(command.get_current_dir(), Some(dir.path()));
                Ok(())
            }).unwrap();
            assert_eq!(calls, 1);
        }
    }

    #[test]
    fn windows_console_fallback_uses_the_same_checked_executable_for_both_actions() {
        let dir = tempfile::tempdir().unwrap();
        let executable = dir.path().join("SBX release 0.35").join("sbx.exe");
        for action in [Action::Start, Action::Shell] {
            let args = action.args("my-project").unwrap();
            let mut calls = 0;
            launch_windows(&executable, "my-project", &args, dir.path(), |command| {
                calls += 1;
                if calls == 1 { return Err(io::Error::from(io::ErrorKind::NotFound)); }
                assert_eq!(command.get_program(), executable.as_os_str());
                assert_eq!(command.get_args().collect::<Vec<_>>(), args.iter().map(OsString::from).collect::<Vec<_>>());
                assert_eq!(command.get_current_dir(), Some(dir.path()));
                Ok(())
            }).unwrap();
            assert_eq!(calls, 2);
        }
    }
}

