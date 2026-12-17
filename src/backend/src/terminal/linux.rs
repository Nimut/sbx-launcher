use crate::error::{AppError, ErrorCode, Result};
use std::{io, path::Path, process::Command};

#[cfg(target_os = "linux")]
pub(super) fn launch(executable: &Path, _name: &str, args: &[String], directory: &Path) -> Result<()> {
    try_terminals(executable, args, directory, |command| command.spawn().map(|_| ()))
}

fn try_terminals(
    executable: &Path,
    args: &[String],
    directory: &Path,
    mut spawn: impl FnMut(&mut Command) -> io::Result<()>,
) -> Result<()> {
    let terminals = [
        ("gnome-terminal", "--"),
        ("kgx", "--"),
        ("konsole", "-e"),
        ("xfce4-terminal", "-x"),
        ("xterm", "-e"),
    ];
    for (terminal, flag) in terminals {
        let mut command = Command::new(terminal);
        command.arg(flag).arg(executable).args(args).current_dir(directory);
        match spawn(&mut command) {
            Ok(()) => return Ok(()),
            Err(error) if error.kind() == io::ErrorKind::NotFound => continue,
            Err(error) => return Err(AppError::new(
                ErrorCode::TerminalStartFailed,
                format!("Terminalstart mit {terminal} fehlgeschlagen: {error}"),
            )),
        }
    }
    Err(AppError::new(
        ErrorCode::TerminalUnavailable,
        "Kein unterstütztes Terminal gefunden (GNOME Terminal, GNOME Console, Konsole, Xfce Terminal oder xterm).",
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::terminal::Action;
    use std::ffi::OsStr;

    #[test]
    fn missing_terminals_are_tried_in_order_with_their_own_flags() {
        let executable = Path::new("/Tools/SBX release/sbx");
        let directory = Path::new("/home/test/SBX Launcher");
        for action in [Action::Start, Action::Shell] {
            let args = action.args("my-project").unwrap();
            let mut attempts = Vec::new();
            let error = try_terminals(executable, &args, directory, |command| {
                assert_eq!(command.get_current_dir(), Some(directory));
                let mut actual = command.get_args();
                attempts.push((command.get_program().to_owned(), actual.next().unwrap().to_owned()));
                assert_eq!(actual.next(), Some(executable.as_os_str()));
                assert!(actual.eq(args.iter().map(OsStr::new)));
                Err(io::ErrorKind::NotFound.into())
            }).unwrap_err();
            assert_eq!(error.code, ErrorCode::TerminalUnavailable);
            assert_eq!(attempts, [
                ("gnome-terminal".into(), "--".into()),
                ("kgx".into(), "--".into()),
                ("konsole".into(), "-e".into()),
                ("xfce4-terminal".into(), "-x".into()),
                ("xterm".into(), "-e".into()),
            ]);
        }
    }

    #[test]
    fn selection_stops_after_success_or_permission_denied() {
        for denied in [false, true] {
            let mut calls = 0;
            let result = try_terminals(Path::new("/bin/sbx"), &[], Path::new("/tmp"), |_| {
                calls += 1;
                if calls == 1 { return Err(io::ErrorKind::NotFound.into()); }
                if denied { return Err(io::ErrorKind::PermissionDenied.into()); }
                Ok(())
            });
            assert_eq!(calls, 2);
            if denied {
                assert_eq!(result.unwrap_err().code, ErrorCode::TerminalStartFailed);
            } else {
                result.unwrap();
            }
        }
    }
}
