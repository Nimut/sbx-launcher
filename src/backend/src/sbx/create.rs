use super::{process, verified_executable};
use crate::{config, error::{AppError, ErrorCode, Result}, models::valid_name};
use serde::Deserialize;
use std::{path::{Component, Path, PathBuf}, process::Command, time::Duration};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CreateSandbox {
    agent: String,
    name: String,
    project_dir: PathBuf,
    cpus: Option<u32>,
    memory_mib: Option<u32>,
    root_size_gib: Option<u32>,
    docker_size_gib: Option<u32>,
}

impl CreateSandbox {
    fn validate(&self) -> Result<()> {
        if !valid_name(&self.name) {
            return Err(AppError::new(ErrorCode::InvalidSandboxName, "Ungültiger Sandbox-Name"));
        }
        // Only agent identifiers, never flags, kit paths or registry references.
        if !self.agent.starts_with(|c: char| c.is_ascii_lowercase())
            || !self.agent.bytes().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-')
            || self.agent == "help" {
            return Err(AppError::validation("Ungültige Agentenkennung"));
        }
        if !self.project_dir.is_absolute() || !self.project_dir.is_dir() {
            return Err(AppError::validation("Der Projektordner muss ein vorhandenes Verzeichnis mit absolutem Pfad sein."));
        }
        // SBX interprets a colon after the drive prefix as a mount target or :ro.
        if self.project_dir.components().any(|part| matches!(part,
            Component::Normal(name) if name.as_encoded_bytes().contains(&b':'))) {
            return Err(AppError::validation("Der Projektordner enthält einen Doppelpunkt, den SBX als Mount-Angabe auswertet."));
        }
        if self.cpus == Some(0) || self.root_size_gib == Some(0) || self.docker_size_gib == Some(0) {
            return Err(AppError::validation("CPU-Anzahl und Speichergrößen müssen größer als null sein."));
        }
        if self.memory_mib.is_some_and(|size| size < 512) {
            return Err(AppError::validation("Der Arbeitsspeicher muss mindestens 512 MiB betragen."));
        }
        Ok(())
    }

    fn command(&self, executable: &Path) -> Command {
        let mut cmd = Command::new(executable);
        cmd.args(["create", "--name", &self.name]);
        if let Some(cpus) = self.cpus {
            cmd.arg("--cpus").arg(cpus.to_string());
        }
        if let Some(memory) = self.memory_mib {
            cmd.arg("--memory").arg(format!("{memory}m"));
        }
        if let Some(size) = self.root_size_gib {
            cmd.env("DOCKER_SANDBOXES_ROOT_SIZE", format!("{size}g"));
        }
        if let Some(size) = self.docker_size_gib {
            cmd.env("DOCKER_SANDBOXES_DOCKER_SIZE", format!("{size}g"));
        }
        cmd.arg(&self.agent).arg(&self.project_dir);
        cmd
    }
}

pub fn create_sandbox(request: CreateSandbox) -> Result<()> {
    request.validate()?;
    let executable = verified_executable(&|_| {})?;
    #[cfg(target_os = "macos")]
    super::daemon::require_running(|args| process::query(&executable, args, &|_| {}))
        .map_err(|error| error.with_sbx_path(&executable))?;
    let timeout = Duration::from_millis(config::get()?.sbx.create_timeout_ms);
    process::run(&mut request.command(&executable), timeout, &|_| {})
        .map(|_| ())
        .map_err(|error| error.with_sbx_path(&executable))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn request(dir: &Path) -> CreateSandbox {
        serde_json::from_value(json!({
            "name": "my.project", "agent": "docker-agent", "projectDir": dir,
        })).unwrap()
    }

    #[test]
    fn omitted_resources_leave_sbx_defaults_and_the_project_is_one_argument() {
        let dir = tempfile::tempdir().unwrap();
        let project = dir.path().join("Projekt – 日本語 & (Test)");
        std::fs::create_dir(&project).unwrap();
        let form = request(&project);
        form.validate().unwrap();
        let cmd = form.command(Path::new("sbx"));
        assert_eq!(cmd.get_args().collect::<Vec<_>>(),
            ["create", "--name", "my.project", "docker-agent", project.to_str().unwrap()]);
        assert_eq!(cmd.get_envs().count(), 0);
    }

    #[test]
    fn all_resource_values_are_forwarded_with_their_own_units() {
        let dir = tempfile::tempdir().unwrap();
        let form: CreateSandbox = serde_json::from_value(json!({
            "name": "my.project", "agent": "codex", "projectDir": dir.path(),
            "cpus": 3, "memoryMib": 1536, "rootSizeGib": 37, "dockerSizeGib": 19,
        })).unwrap();
        form.validate().unwrap();
        let cmd = form.command(Path::new("sbx"));
        assert_eq!(cmd.get_args().collect::<Vec<_>>(), ["create", "--name", "my.project",
            "--cpus", "3", "--memory", "1536m", "codex", dir.path().to_str().unwrap()]);
        let env: std::collections::BTreeMap<_, _> = cmd.get_envs().collect();
        assert_eq!(env[std::ffi::OsStr::new("DOCKER_SANDBOXES_ROOT_SIZE")].unwrap(), "37g");
        assert_eq!(env[std::ffi::OsStr::new("DOCKER_SANDBOXES_DOCKER_SIZE")].unwrap(), "19g");
    }

    #[test]
    fn each_disk_size_can_be_overridden_independently() {
        let dir = tempfile::tempdir().unwrap();
        for (root, docker, key) in [(Some(24), None, "DOCKER_SANDBOXES_ROOT_SIZE"),
            (None, Some(24), "DOCKER_SANDBOXES_DOCKER_SIZE")] {
            let form = CreateSandbox { root_size_gib: root, docker_size_gib: docker, ..request(dir.path()) };
            let cmd = form.command(Path::new("sbx"));
            assert_eq!(cmd.get_envs().collect::<Vec<_>>(), [(key.as_ref(), Some("24g".as_ref()))]);
        }
    }

    #[test]
    fn rejects_invalid_names_agents_and_project_directories_before_launch() {
        let dir = tempfile::tempdir().unwrap();
        let mut form = request(dir.path());
        form.name = "default".into();
        assert_eq!(form.validate().unwrap_err().code, ErrorCode::InvalidSandboxName);
        for agent in ["", "--help", "help", "../kit", "org/kit", "foo bar"] {
            let form = CreateSandbox { agent: agent.into(), ..request(dir.path()) };
            assert_eq!(form.validate().unwrap_err().code, ErrorCode::ValidationFailed);
        }
        let file = dir.path().join("file");
        std::fs::write(&file, "").unwrap();
        for path in [PathBuf::from("."), dir.path().join("missing"), file] {
            assert_eq!(request(&path).validate().unwrap_err().code, ErrorCode::ValidationFailed);
        }
    }

    #[test]
    fn rejects_zero_resources_and_insufficient_memory() {
        let dir = tempfile::tempdir().unwrap();
        for form in [
            CreateSandbox { cpus: Some(0), ..request(dir.path()) },
            CreateSandbox { memory_mib: Some(511), ..request(dir.path()) },
            CreateSandbox { root_size_gib: Some(0), ..request(dir.path()) },
            CreateSandbox { docker_size_gib: Some(0), ..request(dir.path()) },
        ] {
            assert_eq!(form.validate().unwrap_err().code, ErrorCode::ValidationFailed);
        }
        CreateSandbox { memory_mib: Some(512), ..request(dir.path()) }.validate().unwrap();
    }
}
