use serde::Serialize;
use std::{fs, io::Write, path::{Path, PathBuf}};
use crate::models::{Result, Settings, valid_name};

pub fn data_dir() -> Result<PathBuf> {
    #[cfg(windows)]
    let base = std::env::var_os("LOCALAPPDATA");
    #[cfg(not(windows))]
    let base = std::env::var_os("XDG_DATA_HOME").or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".local/share").into_os_string()));
    let dir = PathBuf::from(base.ok_or("Benutzer-Datenverzeichnis nicht gefunden")?).join("SBX-Launcher");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

pub fn load_settings(dir: &Path) -> Result<Settings> {
    match fs::read(dir.join("groups.json")) {
        Ok(data) => {
            let mut s: Settings = serde_json::from_slice(&data).map_err(|e| format!("groups.json ist ungültig: {e}"))?;
            s.groups.extend(s.entries.values().filter(|e| !e.group.is_empty()).map(|e| e.group.clone()));
            validate_settings(&s)?;
            Ok(s)
        },
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Settings::default()),
        Err(e) => Err(e.to_string()),
    }
}

fn save_json(path: &Path, value: &impl Serialize) -> Result<()> {
    let parent = path.parent().ok_or("Kein Zielverzeichnis")?;
    fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    let mut temp = tempfile::NamedTempFile::new_in(parent).map_err(|e| e.to_string())?;
    serde_json::to_writer_pretty(&mut temp, value).map_err(|e| e.to_string())?;
    temp.write_all(b"\n").map_err(|e| e.to_string())?;
    temp.as_file().sync_all().map_err(|e| e.to_string())?;
    temp.persist(path).map_err(|e| e.to_string())?;
    Ok(())
}

pub fn validate_settings(settings: &Settings) -> Result<()> {
    if settings.groups.len() > 2000 || settings.entries.len() > 10000 { return Err("Zu viele Einträge".into()); }
    let good = |s: &str, max: usize| s.len() <= max && !s.chars().any(|c| c.is_control());
    for group in &settings.groups { if group.trim().is_empty() || !good(group, 256) { return Err("Ungültiger Gruppenname".into()); } }
    for (group, parent) in &settings.group_parents {
        if !settings.groups.contains(group) || !settings.groups.contains(parent) {
            return Err("Gruppe oder übergeordnete Gruppe existiert nicht".into());
        }
        let mut current = group;
        for _ in 0..settings.groups.len() {
            let Some(parent) = settings.group_parents.get(current) else { break };
            current = parent;
        }
        if settings.group_parents.contains_key(current) {
            return Err("Gruppenhierarchie enthält einen Zyklus".into());
        }
    }
    for (name, entry) in &settings.entries {
        if !valid_name(name) || !good(&entry.group, 256) || !good(&entry.label, 256) || entry.note.len() > 16000 { return Err("Ungültige Einstellungen".into()); }
        if !entry.group.is_empty() && !settings.groups.contains(&entry.group) { return Err("Gruppe existiert nicht".into()); }
    }
    Ok(())
}

pub fn save_settings(dir: &Path, settings: &Settings) -> Result<()> {
    save_json(&dir.join("groups.json"), settings)
}

