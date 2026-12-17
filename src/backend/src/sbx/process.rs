use crate::{error::{AppError, ErrorCode, Result}, paths};
use std::{process::{Command, Stdio}, time::{Duration, Instant}};

// Only machine-readable codes influence classification. Plain CLI diagnostics
// remain available as details of COMMAND_FAILED regardless of their wording.
fn cli_error_code(stderr: &str) -> ErrorCode {
    #[derive(serde::Deserialize)]
    struct CodedFailure { code: ErrorCode }
    match serde_json::from_str::<CodedFailure>(stderr).map(|error| error.code) {
        Ok(code @ (ErrorCode::SbxUnavailable | ErrorCode::DockerUnavailable | ErrorCode::CommandTimeout
            | ErrorCode::InvalidResponse | ErrorCode::CommandFailed | ErrorCode::Internal)) => code,
        _ => ErrorCode::CommandFailed,
    }
}

// A bounded background process. Drain stdout/stderr concurrently to avoid pipe deadlocks.
pub(super) fn query(executable: &std::path::Path, args: &[&str], on_start: &dyn Fn(Duration)) -> Result<String> {
    let timeout = Duration::from_millis(crate::config::get()?.sbx.query_timeout_ms);
    query_in_directory(executable, args, &paths::data_dir()?, timeout, on_start)
}

fn query_in_directory(executable: &std::path::Path, args: &[&str], directory: &std::path::Path, timeout: Duration,
    on_start: &dyn Fn(Duration)) -> Result<String> {
    use std::io::Read;
    let mut cmd = Command::new(executable);
    cmd.args(args).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped()).current_dir(directory);
    #[cfg(windows)] { use std::os::windows::process::CommandExt; cmd.creation_flags(0x08000000); }
    let mut child = cmd.spawn().map_err(|e| AppError::new(ErrorCode::SbxUnavailable, format!("sbx konnte nicht gestartet werden (Installation/PATH prüfen): {e}")))?;
    on_start(timeout);
    let out = child.stdout.take().ok_or_else(|| AppError::internal("stdout fehlt"))?;
    let err = child.stderr.take().ok_or_else(|| AppError::internal("stderr fehlt"))?;
    fn drain(mut r: impl Read + Send + 'static) -> std::thread::JoinHandle<std::io::Result<Vec<u8>>> {
        std::thread::spawn(move || {
            let mut retained = Vec::new(); let mut buf = [0; 8192];
            loop { let n = r.read(&mut buf)?; if n == 0 { break; }
                if retained.len() + n <= 8 * 1024 * 1024 { retained.extend_from_slice(&buf[..n]); }
                else { return Err(std::io::Error::other("sbx-Ausgabe zu groß")); }
            } Ok(retained)
        })
    }
    let stdout = drain(out); let stderr = drain(err);
    let deadline = Instant::now() + timeout;
    let status = loop {
        match child.try_wait() {
            Ok(Some(s)) => break s,
            Ok(None) if Instant::now() < deadline => std::thread::sleep(Duration::from_millis(50)),
            Ok(None) => { let _ = child.kill(); let _ = child.wait(); return Err(AppError::new(ErrorCode::CommandTimeout, format!("Zeitlimit für sbx {} erreicht", args.join(" ")))); }
            Err(e) => { let _ = child.kill(); let _ = child.wait(); return Err(AppError::internal(e.to_string())); }
        }
    };
    let out = stdout.join().map_err(|_| AppError::internal("stdout-Lesefehler"))?.map_err(|e| AppError::internal(e.to_string()))?;
    let err = stderr.join().map_err(|_| AppError::internal("stderr-Lesefehler"))?.map_err(|e| AppError::internal(e.to_string()))?;
    if !status.success() {
        let stderr = String::from_utf8_lossy(&err);
        return Err(AppError::new(cli_error_code(&stderr),
            format!("sbx meldet {status}: {}", stderr.trim().chars().take(1000).collect::<String>())));
    }
    String::from_utf8(out).map_err(|e| AppError::invalid_response(e.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cli_classification_depends_on_codes_not_diagnostic_words() {
        for text in ["Cannot connect to the Docker daemon", "Docker ist nicht erreichbar.",
            "sbx request timed out", "unexpected error"] {
            assert_eq!(cli_error_code(text), ErrorCode::CommandFailed);
        }
        assert_eq!(cli_error_code(r#"{"code":"DOCKER_UNAVAILABLE","message":"arbitrary"}"#), ErrorCode::DockerUnavailable);
        assert_eq!(cli_error_code(r#"{"code":"COMMAND_TIMEOUT"}"#), ErrorCode::CommandTimeout);
        assert_eq!(cli_error_code(r#"{"code":"COMMAND_TIMEOUT","message":null,"sbxPath":42}"#), ErrorCode::CommandTimeout);
        assert_eq!(cli_error_code(r#"{"code":"UNKNOWN","message":"Docker ist nicht erreichbar"}"#), ErrorCode::CommandFailed);
    }

    // With --exact, the extra filter passes one argument to the child without selecting other tests.
    fn child_args(input: &str) -> [&str; 5] {
        ["--ignored", "--exact", "--nocapture", "sbx::process::tests::process_child", input]
    }

    #[test]
    #[ignore = "Invoked as a child process by the tests below"]
    fn process_child() {
        let input = std::env::args().next_back().unwrap();
        if input == "stall" {
            std::thread::sleep(Duration::from_secs(30));
        }
        println!("child: {input}");
    }

    #[test]
    fn only_spawned_queries_report_their_timeout_once() {
        let dir = tempfile::tempdir().unwrap();
        let timeout = Duration::from_secs(2);
        let reported = std::cell::RefCell::new(Vec::new());
        let on_start = |duration| reported.borrow_mut().push(duration);
        let error = query_in_directory(&dir.path().join("missing"), &[], dir.path(), timeout, &on_start).unwrap_err();
        assert_eq!(error.code, ErrorCode::SbxUnavailable);
        assert!(reported.borrow().is_empty());
        let executable = std::env::current_exe().unwrap();
        let output = query_in_directory(&executable, &child_args("ready"), dir.path(), timeout, &on_start).unwrap();
        assert!(output.contains("child: ready"));
        assert_eq!(reported.into_inner(), [timeout]);
    }

    #[test]
    fn a_stalled_process_is_terminated_when_the_query_deadline_expires() {
        let dir = tempfile::tempdir().unwrap();
        let executable = std::env::current_exe().unwrap();
        let started = Instant::now();
        let error = query_in_directory(&executable, &child_args("stall"),
            dir.path(), Duration::from_millis(100), &|_| {}).unwrap_err();
        assert_eq!(error.code, ErrorCode::CommandTimeout);
        assert!(started.elapsed() < Duration::from_secs(2));
    }
}
