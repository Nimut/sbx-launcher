use serde_json::Value;
use std::{collections::BTreeMap, process::{Command, Stdio}, time::{Duration, Instant}};
use crate::{models::{Result, Sandbox, valid_name}, preferences::data_dir, error::{AppError, ErrorCode}};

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

fn field(v: &Value, keys: &[&str]) -> String {
    keys.iter().find_map(|k| v.get(*k).and_then(Value::as_str)).unwrap_or("").to_string()
}

pub fn parse_list(text: &str) -> Result<Vec<Sandbox>> {
    let value: Value = serde_json::from_str(text).map_err(|e| AppError::invalid_response(format!("Ungültiges sbx-JSON: {e}")))?;
    // sbx >= 0.48 returns an array; older releases wrap it in sandboxes.
    let list = value.as_array().or_else(|| value.get("sandboxes").and_then(Value::as_array)).ok_or_else(|| AppError::invalid_response("Unbekanntes sbx-Listenformat"))?;
    let mut result = BTreeMap::new();
    for row in list {
        let name = field(row, &["name", "Name"]);
        if !valid_name(&name) { return Err(AppError::invalid_response(format!("Nicht unterstützter Sandbox-Name: {name:?}"))); }
        let agent = field(row, &["agent", "Agent"]);
        let status = field(row, &["status", "Status", "state", "State"]);
        result.insert(name.clone(), Sandbox { name, agent, status });
    }
    Ok(result.into_values().collect())
}

#[cfg(windows)]
fn resolve_executable() -> Result<std::path::PathBuf> {
    let path = std::env::var_os("PATH").unwrap_or_default();
    std::env::split_paths(&path).filter(|dir| !dir.as_os_str().is_empty())
        .filter_map(|dir| std::path::absolute(dir.join("sbx.exe")).ok())
        .find(|path| path.metadata().is_ok_and(|info| info.is_file()))
        .ok_or_else(|| AppError::new(ErrorCode::SbxUnavailable, "sbx wurde nicht gefunden (Installation/PATH prüfen)."))
}

#[cfg(not(windows))]
fn resolve_executable() -> Result<std::path::PathBuf> {
    use std::{env, os::unix::fs::PermissionsExt};

    let path = env::var_os("PATH").unwrap_or_default();
    let mut directories: Vec<_> = env::split_paths(&path).filter(|dir| !dir.as_os_str().is_empty()).collect();
    #[cfg(target_os = "macos")]
    {
        // Apps started from Finder do not inherit the login shell's PATH.
        directories.extend(["/opt/homebrew/bin", "/usr/local/bin"].map(std::path::PathBuf::from));
    }
    #[cfg(target_os = "linux")]
    if let Some(home) = env::var_os("HOME") {
        directories.push(std::path::PathBuf::from(home).join(".local/bin"));
    }

    directories.into_iter()
        .filter_map(|dir| std::path::absolute(dir.join("sbx")).ok())
        .find(|path| path.metadata().is_ok_and(|info| info.is_file() && info.permissions().mode() & 0o111 != 0))
        .ok_or_else(|| AppError::new(ErrorCode::SbxUnavailable, "sbx wurde nicht gefunden (Installation/PATH prüfen)."))
}

// A bounded background process. Drain stdout/stderr concurrently to avoid pipe deadlocks.
fn query(executable: &std::path::Path, args: &[&str], on_start: &dyn Fn(Duration)) -> Result<String> {
    let timeout = Duration::from_millis(crate::config::get()?.sbx.query_timeout_ms);
    query_in_directory(executable, args, &data_dir()?, timeout, on_start)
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

pub fn list_sandboxes(on_start: impl Fn(Duration)) -> Result<(std::path::PathBuf, Vec<Sandbox>)> {
    let run = |path: &std::path::Path, args: &[&str]| query(path, args, &on_start);
    let executable = crate::version::verified_executable(resolve_executable, run)?;
    let items = list_with_query(&executable, |args| run(&executable, args))?;
    Ok((executable, items))
}

fn list_with_query(executable: &std::path::Path, mut query: impl FnMut(&[&str]) -> Result<String>) -> Result<Vec<Sandbox>> {
    query(&["ls", "--json"]).and_then(|s| parse_list(&s))
        .map_err(|error| error.with_sbx_path(executable))
}

#[cfg(test)]
mod inventory_error_tests {
    use super::*;
    const EXECUTABLE: &str = "/Docker Sandboxes/sbx";

    #[test]
    fn serializes_stable_inventory_error_codes() {
        use ErrorCode::*;
        for (code, expected) in [(SbxUnavailable, "SBX_UNAVAILABLE"), (DockerUnavailable, "DOCKER_UNAVAILABLE"),
            (CommandTimeout, "COMMAND_TIMEOUT"), (InvalidResponse, "INVALID_RESPONSE"),
            (CommandFailed, "COMMAND_FAILED"), (Internal, "INTERNAL")] {
            assert_eq!(serde_json::to_value(AppError::new(code, "Diagnostic")).unwrap(),
                serde_json::json!({"code": expected, "message": "Diagnostic"}));
        }
    }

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

    #[test]
    fn successful_and_empty_inventories_use_a_single_json_query() {
        for (output, expected) in [(r#"[{"name":"my-project","status":"running"}]"#, 1), ("[]", 0)] {
            let mut calls = 0;
            let items = list_with_query(std::path::Path::new(EXECUTABLE), |args| {
                calls += 1;
                assert_eq!(args, ["ls", "--json"]);
                Ok(output.into())
            }).unwrap();
            assert_eq!(items.len(), expected);
            assert_eq!(calls, 1);
        }
    }

    #[test]
    fn failed_inventory_queries_return_the_original_code_without_retrying() {
        use ErrorCode::*;
        for code in [SbxUnavailable, DockerUnavailable, DataDirectoryUnavailable, CommandTimeout,
            InvalidResponse, Internal, CommandFailed] {
            let mut calls = 0;
            let error = list_with_query(std::path::Path::new(EXECUTABLE), |_| {
                calls += 1;
                Err(AppError::new(code, "Diagnostic"))
            }).unwrap_err();
            assert_eq!(calls, 1);
            assert_eq!(error.code, code);
            assert_eq!(error.sbx_path.as_deref(), Some(EXECUTABLE));
        }
    }

    #[test]
    fn malformed_inventory_responses_fail_without_a_second_query() {
        for output in ["not JSON", "{}", r#"[{"name":"invalid;name"}]"#] {
            let mut calls = 0;
            let error = list_with_query(std::path::Path::new(EXECUTABLE), |_| { calls += 1; Ok(output.into()) }).unwrap_err();
            assert_eq!(calls, 1);
            assert_eq!(error.code, ErrorCode::InvalidResponse);
            assert_eq!(error.sbx_path.as_deref(), Some(EXECUTABLE));
        }
    }

    #[cfg(unix)]
    #[test]
    fn only_spawned_queries_report_their_timeout_once() {
        let dir = tempfile::tempdir().unwrap();
        let timeout = Duration::from_secs(2);
        let reported = std::cell::RefCell::new(Vec::new());
        let on_start = |duration| reported.borrow_mut().push(duration);
        let error = query_in_directory(&dir.path().join("missing"), &[], dir.path(), timeout, &on_start).unwrap_err();
        assert_eq!(error.code, ErrorCode::SbxUnavailable);
        assert!(reported.borrow().is_empty());
        query_in_directory(std::path::Path::new("/bin/sh"), &["-c", "exit 0"], dir.path(), timeout, &on_start).unwrap();
        assert_eq!(reported.into_inner(), [timeout]);
    }

    #[cfg(unix)]
    #[test]
    fn a_stalled_process_is_terminated_when_the_query_deadline_expires() {
        let dir = tempfile::tempdir().unwrap();
        let started = Instant::now();
        let error = query_in_directory(std::path::Path::new("/bin/sh"), &["-c", "exec sleep 30"],
            dir.path(), Duration::from_millis(100), &|_| {}).unwrap_err();
        assert_eq!(error.code, ErrorCode::CommandTimeout);
        assert!(started.elapsed() < Duration::from_secs(2));
    }
}
