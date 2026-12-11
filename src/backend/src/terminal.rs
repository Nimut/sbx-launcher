use crate::models::{Result, valid_name};
#[cfg(windows)]
use crate::preferences::data_dir;
#[cfg(windows)]
use std::process::Command;

#[derive(Clone, Copy)]
pub enum Action { Start, Shell }
impl Action {
    pub fn args(self, name: &str) -> Result<Vec<String>> {
        if !valid_name(name) { return Err("Ungültiger Sandbox-Name".into()); }
        Ok(match self {
            Self::Start => vec!["run".into(), "--name".into(), name.into()],
            Self::Shell => vec!["exec".into(), "-it".into(), name.into(), "bash".into()],
        })
    }
    pub fn text(self, name: &str) -> Result<String> { Ok(format!("sbx {}", self.args(name)?.join(" "))) }
    pub fn launch(self, name: &str) -> Result<()> {
        let args = self.args(name)?;
        #[cfg(windows)] {
            use std::os::windows::process::CommandExt;
            // Fixed commands and validated names only. No project paths, no arbitrary shell strings.
            let dir = data_dir()?;
            let mut wt = Command::new("wt.exe");
            wt.args(["new-tab", "--title", name, "sbx.exe"]).args(&args).current_dir(&dir);
            if wt.spawn().is_ok() { return Ok(()); }
            let mut fallback = Command::new("sbx.exe");
            fallback.args(&args).current_dir(dir).creation_flags(0x00000010);
            fallback.spawn().map(|_| ()).map_err(|e| format!("Terminalstart fehlgeschlagen: {e}"))
        }
        #[cfg(not(windows))] { let _ = args; Err("Terminalstart ist in diesem Build nur unter Windows implementiert.".into()) }
    }
}

