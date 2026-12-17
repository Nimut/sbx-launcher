#[cfg(target_os = "macos")]
use crate::error::{AppError, ErrorCode, Result};
use std::{path::Path, process::Command};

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

fn terminal_command(executable: &Path, args: &[String], directory: &Path) -> Command {
    let mut command = Command::new("/usr/bin/osascript");
    command
        .args(["-e", OPEN_TERMINAL, "--"])
        .arg(directory)
        .arg(executable)
        .args(args);
    command
}

#[cfg(target_os = "macos")]
pub(super) fn launch(executable: &Path, _name: &str, args: &[String], directory: &Path) -> Result<()> {
    let output = terminal_command(executable, args, directory).output().map_err(|error| {
        AppError::new(ErrorCode::TerminalStartFailed, format!("Terminalstart fehlgeschlagen: {error}"))
    })?;
    if !output.status.success() {
        return Err(AppError::new(
            ErrorCode::TerminalStartFailed,
            format!("Terminalstart fehlgeschlagen: {}", String::from_utf8_lossy(&output.stderr).trim()),
        ));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::terminal::Action;
    use std::ffi::OsStr;

    #[test]
    fn osascript_receives_paths_and_sbx_arguments_separately() {
        let executable = Path::new("/Programme/Équipe d'Outils/sbx");
        let directory = Path::new("/Users/O'Neil/Library/Application Support/工作");
        for action in [Action::Start, Action::Shell] {
            let args = action.args("my-project").unwrap();
            let command = terminal_command(executable, &args, directory);
            assert_eq!(command.get_program(), "/usr/bin/osascript");
            let mut actual = command.get_args();
            for expected in ["-e", OPEN_TERMINAL, "--"] {
                assert_eq!(actual.next(), Some(OsStr::new(expected)));
            }
            assert_eq!(actual.next(), Some(directory.as_os_str()));
            assert_eq!(actual.next(), Some(executable.as_os_str()));
            assert!(actual.eq(args.iter().map(OsStr::new)));
        }
    }
}
