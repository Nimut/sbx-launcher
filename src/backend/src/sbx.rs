use serde_json::Value;
use std::{collections::{BTreeMap, BTreeSet}, process::{Command, Stdio}, time::{Duration, Instant}};
use crate::{models::{Result, Sandbox, valid_name}, preferences::data_dir, error::{AppError, ErrorCode}};

// Only machine-readable codes influence classification. Plain CLI diagnostics
// remain available as details of COMMAND_FAILED regardless of their wording.
fn cli_error_code(stderr: &str) -> ErrorCode {
    match serde_json::from_str::<AppError>(stderr).map(|error| error.code) {
        Ok(code @ (ErrorCode::SbxUnavailable | ErrorCode::DockerUnavailable | ErrorCode::CommandTimeout
            | ErrorCode::InvalidResponse | ErrorCode::CommandFailed | ErrorCode::Internal)) => code,
        _ => ErrorCode::CommandFailed,
    }
}

fn combine_inventory_errors(first: AppError, second: AppError) -> AppError {
    use ErrorCode::*;
    // Missing dependencies must hide cached data even when the other query only
    // timed out or returned malformed output. Keep both diagnostics for details.
    let code = [SbxUnavailable, DockerUnavailable, DataDirectoryUnavailable, CommandTimeout, InvalidResponse, Internal, CommandFailed]
        .into_iter().find(|code| *code == first.code || *code == second.code).unwrap_or(Internal);
    AppError::new(code, format!("JSON-Abfrage: {}\nNamensabfrage: {}", first.message, second.message))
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

pub fn parse_quiet(text: &str) -> Result<Vec<Sandbox>> {
    let mut names = BTreeSet::new();
    for name in text.lines().map(str::trim).filter(|s| !s.is_empty()) {
        if !valid_name(name) { return Err(AppError::invalid_response(format!("Unerwartete Ausgabe von sbx ls -q: {name:?}"))); }
        names.insert(name.to_string());
    }
    Ok(names.into_iter().map(|name| Sandbox { name, ..Default::default() }).collect())
}

#[cfg(windows)]
fn sbx_executable() -> Result<&'static str> { Ok("sbx.exe") }

#[cfg(not(windows))]
pub fn sbx_executable() -> Result<std::path::PathBuf> {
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
fn query(args: &[&str]) -> Result<String> {
    use std::io::Read;
    let mut cmd = Command::new(sbx_executable()?);
    cmd.args(args).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped()).current_dir(data_dir()?);
    #[cfg(windows)] { use std::os::windows::process::CommandExt; cmd.creation_flags(0x08000000); }
    let mut child = cmd.spawn().map_err(|e| AppError::new(ErrorCode::SbxUnavailable, format!("sbx konnte nicht gestartet werden (Installation/PATH prüfen): {e}")))?;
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
    let deadline = Instant::now() + Duration::from_secs(15);
    let status = loop {
        match child.try_wait() {
            Ok(Some(s)) => break s,
            Ok(None) if Instant::now() < deadline => std::thread::sleep(Duration::from_millis(50)),
            Ok(None) => { let _ = child.kill(); let _ = child.wait(); return Err(AppError::new(ErrorCode::CommandTimeout, "Zeitlimit für sbx ls erreicht")); }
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

pub fn list_sandboxes() -> Result<Vec<Sandbox>> {
    list_with_query(query)
}

fn list_with_query(mut query: impl FnMut(&[&str]) -> Result<String>) -> Result<Vec<Sandbox>> {
    match query(&["--no-input", "ls", "--json"]).and_then(|s| parse_list(&s)) {
        Ok(items) => Ok(items),
        Err(first) => query(&["ls", "-q"]).and_then(|s| parse_quiet(&s))
            .map_err(|second| combine_inventory_errors(first, second)),
    }
}

#[cfg(test)]
mod inventory_error_tests {
    use super::*;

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
        assert_eq!(cli_error_code(r#"{"code":"UNKNOWN","message":"Docker ist nicht erreichbar"}"#), ErrorCode::CommandFailed);
    }

    #[test]
    fn valid_json_does_not_run_the_fallback() {
        let items = list_with_query(|args| {
            assert_eq!(args, ["--no-input", "ls", "--json"]);
            Ok(r#"[{"name":"my-project","status":"running"}]"#.into())
        }).unwrap();
        assert_eq!(items[0].status, "running");
    }

    #[test]
    fn valid_quiet_fallback_recovers_from_a_failed_json_query() {
        let items = list_with_query(|args| match args {
            ["--no-input", "ls", "--json"] => Err(AppError::new(ErrorCode::CommandFailed, "Unknown option")),
            ["ls", "-q"] => Ok("my-project\nmy-project\n".into()),
            _ => panic!("Unexpected arguments: {args:?}"),
        }).unwrap();
        assert_eq!(items.len(), 1);
        assert_eq!(items[0].name, "my-project");
    }

    #[test]
    fn fallback_errors_preserve_blockers_and_both_diagnostics() {
        use ErrorCode::*;
        for (first, second, expected) in [(InvalidResponse, DockerUnavailable, DockerUnavailable),
            (CommandTimeout, SbxUnavailable, SbxUnavailable), (DockerUnavailable, InvalidResponse, DockerUnavailable),
            (CommandFailed, CommandTimeout, CommandTimeout)] {
            let error = list_with_query(|args| match args {
                ["--no-input", "ls", "--json"] => Err(AppError::new(first, "First diagnostic")),
                ["ls", "-q"] => Err(AppError::new(second, "Second diagnostic")),
                _ => panic!("Unexpected arguments: {args:?}"),
            }).unwrap_err();
            assert_eq!(error.code, expected);
            assert_eq!(error.message, "JSON-Abfrage: First diagnostic\nNamensabfrage: Second diagnostic");
        }
    }

    #[test]
    fn malformed_responses_are_typed_and_keep_both_parse_errors() {
        let error = list_with_query(|args| Ok(if args.ends_with(&["--json"]) { "{}" } else { "invalid;name" }.into())).unwrap_err();
        assert_eq!(error.code, ErrorCode::InvalidResponse);
        assert!(error.message.contains("JSON-Abfrage: Unbekanntes sbx-Listenformat"));
        assert!(error.message.contains("Namensabfrage: Unerwartete Ausgabe von sbx ls -q"));
    }
}

