use serde::{Deserialize, Serialize};
use std::{fs, io::Write, path::{Path, PathBuf}, sync::Mutex};
use crate::{models::{Result, Settings, valid_name}, error::{AppError, ErrorCode}};

pub fn data_dir() -> Result<PathBuf> {
    #[cfg(windows)]
    let base = std::env::var_os("LOCALAPPDATA");
    #[cfg(target_os = "macos")]
    let base = std::env::var_os("HOME").map(|home| PathBuf::from(home).join("Library/Application Support").into_os_string());
    #[cfg(not(any(windows, target_os = "macos")))]
    let base = std::env::var_os("XDG_DATA_HOME").or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".local/share").into_os_string()));
    let dir = PathBuf::from(base.ok_or_else(|| AppError::new(ErrorCode::DataDirectoryUnavailable, "Benutzer-Datenverzeichnis nicht gefunden"))?).join("SBX-Launcher");
    fs::create_dir_all(&dir).map_err(|e| AppError::new(ErrorCode::DataDirectoryUnavailable, e.to_string()))?;
    Ok(dir)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Theme {
    Light,
    Dark,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ColumnSizes {
    pub sidebar: u32,
    pub details: u32,
    pub details_height: u32,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct ViewSettings {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub theme: Option<Theme>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub columns: Option<ColumnSizes>,
}

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Preferences {
    #[serde(flatten)]
    pub settings: Settings,
    pub view: ViewSettings,
}

const SETTINGS_FILE: &str = "settings.json";
static SETTINGS_LOCK: Mutex<()> = Mutex::new(());

fn read_json<T: serde::de::DeserializeOwned>(dir: &Path, name: &str) -> Result<Option<T>> {
    match fs::read(dir.join(name)) {
        Ok(data) => serde_json::from_slice(&data)
            .map(Some)
            .map_err(|error| AppError::new(ErrorCode::PreferencesInvalid, format!("{} ist ungültig: {error}", dir.join(name).display()))),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(AppError::new(ErrorCode::PreferencesRead, format!("{} konnte nicht gelesen werden: {error}", dir.join(name).display()))),
    }
}

fn read_preferences(dir: &Path) -> Result<Preferences> {
    let mut preferences = read_json::<Preferences>(dir, SETTINGS_FILE)?.unwrap_or_default();
    let settings = &mut preferences.settings;
    settings.groups.extend(settings.entries.values()
        .filter(|entry| !entry.group.is_empty()).map(|entry| entry.group.clone()));
    let invalid = |error| AppError::new(ErrorCode::PreferencesInvalid, format!("{} ist ungültig: {error}", dir.join(SETTINGS_FILE).display()));
    validate_settings(settings).map_err(invalid)?;
    validate_view(&preferences.view).map_err(invalid)?;
    Ok(preferences)
}

pub fn load_preferences(dir: &Path) -> Result<Preferences> {
    let _guard = SETTINGS_LOCK.lock().map_err(|error| AppError::new(ErrorCode::PreferencesRead, error.to_string()))?;
    read_preferences(dir)
}

fn validate_view(view: &ViewSettings) -> Result<()> {
    if let Some(sizes) = view.columns {
        let layout = &crate::config::get()?.layout;
        let minimum = &layout.minimum_sizes;
        for (value, minimum) in [(sizes.sidebar, minimum.sidebar), (sizes.details, minimum.details),
            (sizes.details_height, minimum.details_height)] {
            if !(minimum..=layout.maximum_size).contains(&value) {
                return Err(AppError::validation("Ungültige Spaltengrößen"));
            }
        }
    }
    Ok(())
}

fn save_json(path: &Path, value: &impl Serialize) -> Result<()> {
    let result: std::result::Result<(), String> = (|| {
        let parent = path.parent().ok_or("Kein Zielverzeichnis")?;
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        let mut temp = tempfile::NamedTempFile::new_in(parent).map_err(|e| e.to_string())?;
        serde_json::to_writer_pretty(&mut temp, value).map_err(|e| e.to_string())?;
        temp.write_all(b"\n").map_err(|e| e.to_string())?;
        temp.as_file().sync_all().map_err(|e| e.to_string())?;
        temp.persist(path).map_err(|e| e.to_string())?;
        Ok(())
    })();
    result.map_err(|error| AppError::new(ErrorCode::PreferencesWrite, format!("{} konnte nicht gespeichert werden: {error}", path.display())))
}

pub fn validate_settings(settings: &Settings) -> Result<()> {
    if settings.groups.len() > 2000 || settings.entries.len() > 10000 { return Err(AppError::validation("Zu viele Einträge")); }
    let good = |s: &str, max: usize| s.len() <= max && !s.chars().any(|c| c.is_control());
    for group in &settings.groups { if group.trim().is_empty() || !good(group, 256) { return Err(AppError::validation("Ungültiger Gruppenname")); } }
    for (id, name) in &settings.group_names {
        if !settings.groups.contains(id) { return Err(AppError::validation("Gruppe existiert nicht")); }
        if name.trim().is_empty() || !good(name, 256) { return Err(AppError::validation("Ungültiger Gruppenname")); }
    }
    let mut siblings = std::collections::BTreeSet::new();
    for id in &settings.groups {
        let parent = settings.group_parents.get(id).map(String::as_str).unwrap_or("");
        let name = settings.group_names.get(id).unwrap_or(id);
        if !siblings.insert((parent, name)) { return Err(AppError::validation("Gruppenname unter dieser übergeordneten Gruppe bereits vorhanden")); }
    }
    for (group, parent) in &settings.group_parents {
        if !settings.groups.contains(group) || !settings.groups.contains(parent) {
            return Err(AppError::validation("Gruppe oder übergeordnete Gruppe existiert nicht"));
        }
        let mut current = group;
        for _ in 0..settings.groups.len() {
            let Some(parent) = settings.group_parents.get(current) else { break };
            current = parent;
        }
        if settings.group_parents.contains_key(current) {
            return Err(AppError::validation("Gruppenhierarchie enthält einen Zyklus"));
        }
    }
    for (name, entry) in &settings.entries {
        if !valid_name(name) || !good(&entry.group, 256) || !good(&entry.label, 256) || entry.note.len() > 16000 { return Err(AppError::validation("Ungültige Einstellungen")); }
        if !entry.group.is_empty() && !settings.groups.contains(&entry.group) { return Err(AppError::validation("Gruppe existiert nicht")); }
    }
    Ok(())
}

pub fn save_settings(dir: &Path, settings: Settings) -> Result<()> {
    validate_settings(&settings)?;
    let _guard = SETTINGS_LOCK.lock().map_err(|error| AppError::new(ErrorCode::PreferencesRead, error.to_string()))?;
    let mut preferences = read_preferences(dir)?;
    preferences.settings = settings;
    save_json(&dir.join(SETTINGS_FILE), &preferences)
}

pub fn save_view(dir: &Path, view: ViewSettings) -> Result<()> {
    validate_view(&view)?;
    let _guard = SETTINGS_LOCK.lock().map_err(|error| AppError::new(ErrorCode::PreferencesRead, error.to_string()))?;
    let mut preferences = read_preferences(dir)?;
    preferences.view.theme = view.theme.or(preferences.view.theme);
    preferences.view.columns = view.columns.or(preferences.view.columns);
    save_json(&dir.join(SETTINGS_FILE), &preferences)
}

pub fn recreate_preferences(dir: &Path, settings: Settings, view: ViewSettings) -> Result<()> {
    validate_settings(&settings)?;
    validate_view(&view)?;
    let _guard = SETTINGS_LOCK.lock().map_err(|error| AppError::new(ErrorCode::PreferencesRead, error.to_string()))?;
    save_json(&dir.join(SETTINGS_FILE), &Preferences { settings, view })
}

