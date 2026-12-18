use std::{path::{Path, PathBuf}, sync::Mutex};
use semver::Version;
use crate::error::{AppError, ErrorCode, Result};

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
    let minimum = &crate::config::get()?.sbx.minimum_version;
    if &version < minimum {
        return Err(AppError::new(ErrorCode::SbxVersionUnsupported,
            format!("Installierte SBX-CLI-Version: {version}\nErforderliche Mindestversion: {minimum}")));
    }
    Ok(())
}

#[derive(Default)]
struct VersionCheck {
    executable: Option<PathBuf>,
    version: Option<Version>,
}

static VERSION_CHECK: Mutex<VersionCheck> = Mutex::new(VersionCheck { executable: None, version: None });

// Inspect the last check without starting SBX or waiting for a running query.
pub(crate) fn cli_info() -> (Option<String>, Option<String>) {
    let Ok(check) = VERSION_CHECK.try_lock() else { return (None, None); };
    (check.version.as_ref().map(ToString::to_string),
        check.executable.as_ref().map(|path| path.display().to_string()))
}

impl VersionCheck {
    fn executable(&mut self, resolve: impl FnOnce() -> Result<PathBuf>,
        mut query: impl FnMut(&Path, &[&str]) -> Result<String>) -> Result<PathBuf> {
        if let Some(executable) = &self.executable { return Ok(executable.clone()); }
        self.version = None;
        let executable = resolve()?;
        match query(&executable, &["version"]) {
            Ok(output) => parse_version_output(&output),
            Err(error) if matches!(error.code, ErrorCode::CommandFailed | ErrorCode::InvalidResponse) =>
                Err(AppError::new(ErrorCode::SbxVersionUnknown, error.message)),
            Err(error) => Err(error),
        }.and_then(|version| {
            self.version = Some(version.clone());
            validate(version)
        }).map_err(|error| error.with_sbx_path(&executable))?;
        self.executable = Some(executable.clone());
        Ok(executable)
    }
}

pub(super) fn verified_executable(resolve: impl FnOnce() -> Result<PathBuf>,
    query: impl FnMut(&Path, &[&str]) -> Result<String>) -> Result<PathBuf> {
    VERSION_CHECK.lock().map_err(|error| AppError::internal(error.to_string()))?.executable(resolve, query)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fixtures() -> serde_json::Value {
        serde_json::from_str(include_str!("../../../frontend/tests/ui/fixtures.json")).unwrap()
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
    fn successful_check_pins_the_executable_without_resolving_or_querying_again() {
        let mut check = VersionCheck::default();
        let first = std::env::temp_dir().join("first SBX").join("sbx.exe");
        let second = std::env::temp_dir().join("second SBX").join("sbx.exe");
        let mut resolutions = 0;
        let mut calls = 0;
        let mut resolve = || {
            resolutions += 1;
            Ok(if resolutions == 1 { first.clone() } else { second.clone() })
        };
        let mut query = |executable: &Path, args: &[&str]| {
            calls += 1;
            assert_eq!(executable, first);
            assert_eq!(args, ["version"]);
            Ok(response("v0.35.0"))
        };
        for _ in 0..4 {
            assert_eq!(check.executable(&mut resolve, &mut query).unwrap(), first);
        }
        assert_eq!(check.version.unwrap().to_string(), "0.35.0");
        assert_eq!(resolutions, 1);
        assert_eq!(calls, 1);
    }

    #[test]
    fn failed_checks_are_retried_until_a_supported_version_is_available() {
        let mut check = VersionCheck::default();
        let old = std::env::temp_dir().join("old SBX").join("sbx.exe");
        let updated = std::env::temp_dir().join("updated SBX").join("sbx.exe");
        let error = check.executable(|| Ok(old.clone()), |_, _| Ok(response("v0.34.0"))).unwrap_err();
        assert_eq!(error.code, ErrorCode::SbxVersionUnsupported);
        assert_eq!(check.version.as_ref().unwrap().to_string(), "0.34.0");
        assert_eq!(error.sbx_path.as_deref(), Some(old.to_string_lossy().as_ref()));
        let error = check.executable(|| Ok(old.clone()), |_, _| Ok("{}".into())).unwrap_err();
        assert_eq!(error.code, ErrorCode::SbxVersionUnknown);
        assert!(check.version.is_none());
        assert_eq!(error.sbx_path.as_deref(), Some(old.to_string_lossy().as_ref()));
        assert_eq!(check.executable(|| Ok(updated.clone()), |_, _| Ok(response("v0.56.0"))).unwrap(), updated);
        assert_eq!(check.executable(|| panic!("Path must remain pinned"), |_, _| panic!("Version must remain verified")).unwrap(), updated);
    }

    #[test]
    fn failed_path_resolution_can_be_retried_after_installation() {
        let mut check = VersionCheck::default();
        let error = check.executable(|| Err(AppError::new(ErrorCode::SbxUnavailable, "Diagnostic")),
            |_, _| panic!("A missing executable must not be queried")).unwrap_err();
        assert_eq!(error.code, ErrorCode::SbxUnavailable);
        assert!(error.sbx_path.is_none());
        let installed = std::env::temp_dir().join("installed SBX").join("sbx.exe");
        assert_eq!(check.executable(|| Ok(installed.clone()), |_, _| Ok(response("v0.35.0"))).unwrap(), installed);
    }

    #[test]
    fn a_new_app_session_requires_a_new_version_check() {
        let mut previous_session = VersionCheck::default();
        let previous = std::env::temp_dir().join("previous SBX").join("sbx.exe");
        previous_session.executable(|| Ok(previous), |_, _| Ok(response("v0.35.0"))).unwrap();
        let mut new_session = VersionCheck::default();
        let executable = std::env::temp_dir().join("new SBX").join("sbx.exe");
        let error = new_session.executable(|| Ok(executable), |_, _| Ok(response("v0.34.0"))).unwrap_err();
        assert_eq!(error.code, ErrorCode::SbxVersionUnsupported);
    }

    #[test]
    fn operational_failures_keep_their_codes_without_trying_a_second_version_command() {
        for code in [ErrorCode::SbxUnavailable, ErrorCode::CommandTimeout, ErrorCode::Internal] {
            let mut check = VersionCheck::default();
            let mut calls = 0;
            let error = check.executable(|| Ok(std::env::temp_dir().join("sbx.exe")), |_, _| {
                calls += 1; Err(AppError::new(code, "Any diagnostic"))
            }).unwrap_err();
            assert_eq!(calls, 1);
            assert_eq!(error.code, code);
        }
    }

    #[test]
    fn unreadable_version_queries_fail_without_a_second_command() {
        for code in [ErrorCode::CommandFailed, ErrorCode::InvalidResponse] {
            let mut check = VersionCheck::default();
            let mut calls = 0;
            let error = check.executable(|| Ok(std::env::temp_dir().join("sbx.exe")), |_, args| {
                calls += 1;
                assert_eq!(args, ["version"]);
                Err(AppError::new(code, "Diagnostic"))
            }).unwrap_err();
            assert_eq!(calls, 1);
            assert_eq!(error.code, ErrorCode::SbxVersionUnknown);
        }
    }
}
