mod executable;
mod process;
mod version;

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

pub fn list_sandboxes(on_start: impl Fn(Duration)) -> Result<(std::path::PathBuf, Vec<Sandbox>)> {
    let run = |path: &std::path::Path, args: &[&str]| process::query(path, args, &on_start);
    let executable = version::verified_executable(executable::resolve, run)?;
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
    use crate::error::ErrorCode;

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
}
