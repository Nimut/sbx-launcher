use crate::error::{AppError, ErrorCode, Result};
use std::{path::Path, process::Command};

#[cfg(windows)]
pub(super) fn launch(executable: &Path, name: &str, args: &[String], directory: &Path) -> Result<()> {
    launch_with(executable, name, args, directory, |command| command.spawn().map(|_| ()))
}

fn launch_with(executable: &Path, name: &str, args: &[String], directory: &Path,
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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::terminal::Action;
    use std::{ffi::OsString, io};

    #[test]
    fn windows_terminal_receives_the_checked_executable_as_a_single_argument() {
        let dir = tempfile::tempdir().unwrap();
        let executable = dir.path().join("SBX release 0.35").join("sbx.exe");
        for action in [Action::Start, Action::Shell] {
            let args = action.args("my-project").unwrap();
            let mut calls = 0;
            launch_with(&executable, "my-project", &args, dir.path(), |command| {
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
            launch_with(&executable, "my-project", &args, dir.path(), |command| {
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
