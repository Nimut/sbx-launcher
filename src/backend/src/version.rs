use std::sync::Mutex;
use semver::Version;
use serde::Deserialize;
use crate::error::{AppError, ErrorCode, Result};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Compatibility {
    minimum_version: Version,
}

fn minimum_version() -> Result<Version> {
    serde_json::from_str::<Compatibility>(include_str!("../../sbx-compatibility.json"))
        .map(|config| config.minimum_version)
        .map_err(|error| AppError::internal(error.to_string()))
}

fn unknown_version(output: &str) -> AppError {
    AppError::new(ErrorCode::SbxVersionUnknown,
        format!("Die CLI-Version konnte nicht aus der SBX-Versionsausgabe ermittelt werden:\n{}",
            output.chars().take(1000).collect::<String>()))
}

fn parse_version(value: &str) -> Result<Version> {
    Version::parse(value.trim().strip_prefix('v').unwrap_or(value.trim()))
        .map_err(|_| unknown_version(value))
}

fn parse_version_output(output: &str) -> Result<Version> {
    let mut lines = output.lines().filter(|line| !line.trim().is_empty());
    let line = lines.next().ok_or_else(|| unknown_version(output))?.trim();
    if lines.next().is_some() { return Err(unknown_version(output)); }
    let value = line.strip_prefix("sbx version")
        .and_then(|value| value.strip_prefix(':').or_else(|| value.strip_prefix(' ')))
        .and_then(|value| value.split_whitespace().next())
        .ok_or_else(|| unknown_version(output))?;
    parse_version(value)
}

fn validate(version: Version) -> Result<()> {
    let minimum = minimum_version()?;
    if version < minimum {
        return Err(AppError::new(ErrorCode::SbxVersionUnsupported,
            format!("Installierte SBX-CLI-Version: {version}\nErforderliche Mindestversion: {minimum}")));
    }
    Ok(())
}

#[derive(Default)]
struct VersionCheck {
    verified: bool,
}

static VERSION_CHECK: Mutex<VersionCheck> = Mutex::new(VersionCheck { verified: false });

impl VersionCheck {
    fn check(&mut self, mut query: impl FnMut(&[&str]) -> Result<String>) -> Result<()> {
        if self.verified { return Ok(()); }
        let version = match query(&["version"]) {
            Ok(output) => parse_version_output(&output)?,
            Err(error) if matches!(error.code, ErrorCode::CommandFailed | ErrorCode::InvalidResponse) =>
                return Err(AppError::new(ErrorCode::SbxVersionUnknown, error.message)),
            Err(error) => return Err(error),
        };
        validate(version)?;
        self.verified = true;
        Ok(())
    }
}

pub(crate) fn ensure_supported(query: impl FnMut(&[&str]) -> Result<String>) -> Result<()> {
    VERSION_CHECK.lock().map_err(|error| AppError::internal(error.to_string()))?.check(query)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fixtures() -> serde_json::Value {
        serde_json::from_str(include_str!("../../frontend/tests/ui/fixtures.json")).unwrap()
    }

    fn response(version: &str) -> String {
        let output = fixtures()["cli"]["versions"][1]["versionOutput"].as_str().unwrap().to_string();
        output.replace("v0.35.0", version)
    }

    #[test]
    fn compares_versions_semantically_and_rejects_prereleases_below_the_minimum() {
        for value in ["v0.35.0", "0.35.1", "0.47.0", "0.48.0", "0.56.0", "0.100.0", "1.0.0", "0.35.0+build.1"] {
            validate(parse_version(value).unwrap()).unwrap();
        }
        for value in ["0.1.0", "0.32.0", "0.33.0", "0.34.99", "0.35.0-rc.1"] {
            let error = validate(parse_version(value).unwrap()).unwrap_err();
            assert_eq!(error.code, ErrorCode::SbxVersionUnsupported);
        }
    }

    #[test]
    fn real_cli_version_outputs_confirm_the_boundary_and_both_known_formats() {
        for fixture in fixtures()["cli"]["versions"].as_array().unwrap() {
            let version = parse_version_output(fixture["versionOutput"].as_str().unwrap()).unwrap();
            assert_eq!(version.to_string(), fixture["version"].as_str().unwrap());
            let result = validate(version);
            if fixture["supported"].as_bool().unwrap() { result.unwrap(); }
            else { assert_eq!(result.unwrap_err().code, ErrorCode::SbxVersionUnsupported); }
        }
    }

    #[test]
    fn unreadable_versions_are_unknown_instead_of_assumed_supported() {
        for output in ["", "Docker 99.0.0", "sbx version development", "sbx versions 99.0.0", "sbx version v0.35.0\nserver 99.0.0",
            r#"{"client":{"version":"99.0.0"}}"#] {
            assert_eq!(parse_version_output(output).unwrap_err().code, ErrorCode::SbxVersionUnknown);
        }
    }

    #[test]
    fn successful_check_is_shared_by_all_later_accesses_during_the_app_session() {
        let mut check = VersionCheck::default();
        let mut calls = 0;
        check.check(|args| {
            calls += 1;
            assert_eq!(args, ["version"]);
            Ok(response("v0.35.0"))
        }).unwrap();
        for _ in 0..3 {
            check.check(|_| panic!("Later accesses must use the successful startup check")).unwrap();
        }
        assert_eq!(calls, 1);
    }

    #[test]
    fn failed_checks_are_retried_until_a_supported_version_is_available() {
        let mut check = VersionCheck::default();
        let error = check.check(|_| Ok(response("v0.34.0"))).unwrap_err();
        assert_eq!(error.code, ErrorCode::SbxVersionUnsupported);
        let error = check.check(|_| Ok("{}".into())).unwrap_err();
        assert_eq!(error.code, ErrorCode::SbxVersionUnknown);
        check.check(|_| Ok(response("v0.56.0"))).unwrap();
        check.check(|_| panic!("Successful check should be reused")).unwrap();
    }

    #[test]
    fn a_new_app_session_requires_a_new_version_check() {
        let mut previous_session = VersionCheck::default();
        previous_session.check(|_| Ok(response("v0.35.0"))).unwrap();
        let mut new_session = VersionCheck::default();
        let error = new_session.check(|_| Ok(response("v0.34.0"))).unwrap_err();
        assert_eq!(error.code, ErrorCode::SbxVersionUnsupported);
    }

    #[test]
    fn operational_failures_keep_their_codes_without_trying_a_second_version_command() {
        for code in [ErrorCode::SbxUnavailable, ErrorCode::CommandTimeout, ErrorCode::Internal] {
            let mut check = VersionCheck::default();
            let mut calls = 0;
            let error = check.check(|_| { calls += 1; Err(AppError::new(code, "Any diagnostic")) }).unwrap_err();
            assert_eq!(calls, 1);
            assert_eq!(error.code, code);
        }
    }

    #[test]
    fn unreadable_version_queries_fail_without_a_second_command() {
        for code in [ErrorCode::CommandFailed, ErrorCode::InvalidResponse] {
            let mut check = VersionCheck::default();
            let mut calls = 0;
            let error = check.check(|args| {
                calls += 1;
                assert_eq!(args, ["version"]);
                Err(AppError::new(code, "Diagnostic"))
            }).unwrap_err();
            assert_eq!(calls, 1);
            assert_eq!(error.code, ErrorCode::SbxVersionUnknown);
        }
    }
}
