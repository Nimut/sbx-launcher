mod create;
mod daemon;
mod executable;
mod process;
mod version;

pub(crate) use version::cli_info;
pub use create::{create_sandbox, CreateSandbox};
use serde_json::Value;
use std::{collections::BTreeMap, time::Duration};
use crate::{error::AppError, models::{Result, Sandbox, valid_name}};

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

fn verified_executable(on_start: &dyn Fn(Duration)) -> Result<std::path::PathBuf> {
    version::verified_executable(executable::resolve, |path, args| process::query(path, args, on_start))
}

pub fn list_sandboxes(on_start: impl Fn(Duration)) -> Result<(std::path::PathBuf, Vec<Sandbox>)> {
    let executable = verified_executable(&on_start)?;
    let items = list_with_query(&executable, cfg!(target_os = "macos"),
        |args| process::query(&executable, args, &on_start))?;
    Ok((executable, items))
}

fn list_with_query(executable: &std::path::Path, require_daemon: bool,
    mut query: impl FnMut(&[&str]) -> Result<String>) -> Result<Vec<Sandbox>> {
    // Listing can start sandboxd. This check also covers the fresh list before run and exec.
    if require_daemon {
        daemon::require_running(&mut query).map_err(|error| error.with_sbx_path(executable))?;
    }
    query(&["ls", "--json"]).and_then(|s| parse_list(&s))
        .map_err(|error| error.with_sbx_path(executable))
}

#[cfg(test)]
mod inventory_error_tests {
    use super::*;
    use crate::error::ErrorCode;

    const EXECUTABLE: &str = "/Docker Sandboxes/sbx";

    #[test]
    fn serializes_stable_inventory_error_codes() {
        use ErrorCode::*;
        for (code, expected) in [(SbxUnavailable, "SBX_UNAVAILABLE"), (DockerUnavailable, "DOCKER_UNAVAILABLE"),
            (SbxDaemonStopped, "SBX_DAEMON_STOPPED"), (SbxDaemonStatusUnknown, "SBX_DAEMON_STATUS_UNKNOWN"),
            (CommandTimeout, "COMMAND_TIMEOUT"), (InvalidResponse, "INVALID_RESPONSE"),
            (CommandFailed, "COMMAND_FAILED"), (Internal, "INTERNAL")] {
            assert_eq!(serde_json::to_value(AppError::new(code, "Diagnostic")).unwrap(),
                serde_json::json!({"code": expected, "message": "Diagnostic"}));
        }
    }

    #[test]
    fn successful_and_empty_inventories_use_a_single_json_query() {
        for (output, expected) in [(r#"[{"name":"my-project","status":"running"}]"#, 1), ("[]", 0)] {
            let mut calls = 0;
            let items = list_with_query(std::path::Path::new(EXECUTABLE), false, |args| {
                calls += 1;
                assert_eq!(args, ["ls", "--json"]);
                Ok(output.into())
            }).unwrap();
            assert_eq!(items.len(), expected);
            assert_eq!(calls, 1);
        }
    }

    #[test]
    fn macos_checks_the_daemon_again_before_each_list_and_never_starts_it() {
        let path = std::path::Path::new(EXECUTABLE);
        let mut calls = Vec::new();
        for status in ["running", "stopped", "running"] {
            let result = list_with_query(path, true, |args| {
                calls.push(args.join(" "));
                match args {
                    ["daemon", "status", "--json"] => Ok(serde_json::json!({"status":status,"socket":"/tmp/sbx.sock"}).to_string()),
                    ["ls", "--json"] => Ok("[]".into()),
                    _ => panic!("unexpected SBX command: {args:?}"),
                }
            });
            if status == "stopped" {
                let error = result.unwrap_err();
                assert_eq!(error.code, ErrorCode::SbxDaemonStopped);
                assert_eq!(error.sbx_path.as_deref(), Some(EXECUTABLE));
            } else {
                assert!(result.unwrap().is_empty());
            }
        }
        assert_eq!(calls, ["daemon status --json", "ls --json", "daemon status --json",
            "daemon status --json", "ls --json"]);
    }

    #[test]
    fn macos_skips_the_list_when_the_daemon_cannot_be_verified() {
        for response in [Ok("not JSON"), Ok("{}"), Ok(r#"{"status":"starting"}"#),
            Err(AppError::new(ErrorCode::CommandTimeout, "Zeitlimit"))] {
            let error = list_with_query(std::path::Path::new(EXECUTABLE), true, |args| {
                assert_eq!(args, ["daemon", "status", "--json"]);
                response.clone().map(String::from)
            }).unwrap_err();
            assert_eq!(error.code, ErrorCode::SbxDaemonStatusUnknown);
            assert_eq!(error.sbx_path.as_deref(), Some(EXECUTABLE));
        }
    }

    #[test]
    fn failed_inventory_queries_return_the_original_code_without_retrying() {
        use ErrorCode::*;
        for code in [SbxUnavailable, DockerUnavailable, DataDirectoryUnavailable, CommandTimeout,
            InvalidResponse, Internal, CommandFailed] {
            let mut calls = 0;
            let error = list_with_query(std::path::Path::new(EXECUTABLE), false, |_| {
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
            let error = list_with_query(std::path::Path::new(EXECUTABLE), false, |_| { calls += 1; Ok(output.into()) }).unwrap_err();
            assert_eq!(calls, 1);
            assert_eq!(error.code, ErrorCode::InvalidResponse);
            assert_eq!(error.sbx_path.as_deref(), Some(EXECUTABLE));
        }
    }
}
