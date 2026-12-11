use serde_json::Value;
use std::{collections::{BTreeMap, BTreeSet}, process::{Command, Stdio}, time::{Duration, Instant}};
use crate::{models::{Result, Sandbox, valid_name}, preferences::data_dir};

fn field(v: &Value, keys: &[&str]) -> String {
    keys.iter().find_map(|k| v.get(*k).and_then(Value::as_str)).unwrap_or("").to_string()
}

pub fn parse_list(text: &str) -> Result<Vec<Sandbox>> {
    let value: Value = serde_json::from_str(text).map_err(|e| format!("Ungültiges sbx-JSON: {e}"))?;
    // sbx >= 0.48 returns an array; older releases wrap it in sandboxes.
    let list = value.as_array().or_else(|| value.get("sandboxes").and_then(Value::as_array)).ok_or("Unbekanntes sbx-Listenformat")?;
    let mut result = BTreeMap::new();
    for row in list {
        let name = field(row, &["name", "Name"]);
        if !valid_name(&name) { return Err(format!("Nicht unterstützter Sandbox-Name: {name:?}")); }
        let agent = field(row, &["agent", "Agent"]);
        let status = field(row, &["status", "Status", "state", "State"]);
        result.insert(name.clone(), Sandbox { name, agent, status });
    }
    Ok(result.into_values().collect())
}

pub fn parse_quiet(text: &str) -> Result<Vec<Sandbox>> {
    let mut names = BTreeSet::new();
    for name in text.lines().map(str::trim).filter(|s| !s.is_empty()) {
        if !valid_name(name) { return Err(format!("Unerwartete Ausgabe von sbx ls -q: {name:?}")); }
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
        .ok_or_else(|| "sbx wurde nicht gefunden (Installation/PATH prüfen).".into())
}

// A bounded background process. Drain stdout/stderr concurrently to avoid pipe deadlocks.
fn query(args: &[&str]) -> Result<String> {
    use std::io::Read;
    let mut cmd = Command::new(sbx_executable()?);
    cmd.args(args).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped()).current_dir(data_dir()?);
    #[cfg(windows)] { use std::os::windows::process::CommandExt; cmd.creation_flags(0x08000000); }
    let mut child = cmd.spawn().map_err(|e| format!("sbx konnte nicht gestartet werden (Installation/PATH prüfen): {e}"))?;
    let out = child.stdout.take().ok_or("stdout fehlt")?;
    let err = child.stderr.take().ok_or("stderr fehlt")?;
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
            Ok(None) => { let _ = child.kill(); let _ = child.wait(); return Err("Zeitlimit für sbx ls erreicht".into()); }
            Err(e) => { let _ = child.kill(); let _ = child.wait(); return Err(e.to_string()); }
        }
    };
    let out = stdout.join().map_err(|_| "stdout-Lesefehler")?.map_err(|e| e.to_string())?;
    let err = stderr.join().map_err(|_| "stderr-Lesefehler")?.map_err(|e| e.to_string())?;
    if !status.success() { return Err(format!("sbx meldet {status}: {}", String::from_utf8_lossy(&err).trim().chars().take(1000).collect::<String>())); }
    String::from_utf8(out).map_err(|e| e.to_string())
}

pub fn list_sandboxes() -> Result<Vec<Sandbox>> {
    match query(&["--no-input", "ls", "--json"]).and_then(|s| parse_list(&s)) {
        Ok(items) => Ok(items),
        Err(first) => query(&["ls", "-q"]).and_then(|s| parse_quiet(&s)).map_err(|second| format!("JSON-Abfrage: {first}\nNamensabfrage: {second}")),
    }
}

