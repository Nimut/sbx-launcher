use super::{validate_settings, validate_view, Preferences, ViewSettings};
use crate::{error::{AppError, ErrorCode, Result}, models::{valid_name, Entry, Settings}};
use serde::Serialize;
use std::{fs, io::Write, path::Path, sync::Mutex};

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
    let preferences = read_json::<Preferences>(dir, SETTINGS_FILE)?.unwrap_or_default();
    let invalid = |error| AppError::new(ErrorCode::PreferencesInvalid, format!("{} ist ungültig: {error}", dir.join(SETTINGS_FILE).display()));
    validate_settings(&preferences.settings).map_err(invalid)?;
    validate_view(&preferences.view).map_err(invalid)?;
    Ok(preferences)
}

pub fn load_preferences(dir: &Path) -> Result<Preferences> {
    let _guard = SETTINGS_LOCK.lock().map_err(|error| AppError::new(ErrorCode::PreferencesRead, error.to_string()))?;
    read_preferences(dir)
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

pub fn save_settings(dir: &Path, settings: Settings) -> Result<()> {
    validate_settings(&settings)?;
    let _guard = SETTINGS_LOCK.lock().map_err(|error| AppError::new(ErrorCode::PreferencesRead, error.to_string()))?;
    let mut preferences = read_preferences(dir)?;
    preferences.settings = settings;
    save_json(&dir.join(SETTINGS_FILE), &preferences)
}

pub(super) fn update_settings(dir: &Path, change: impl FnOnce(&mut Settings) -> Result<bool>) -> Result<Settings> {
    let _guard = SETTINGS_LOCK.lock().map_err(|error| AppError::new(ErrorCode::PreferencesRead, error.to_string()))?;
    let mut preferences = read_preferences(dir)?;
    if change(&mut preferences.settings)? {
        validate_settings(&preferences.settings)?;
        save_json(&dir.join(SETTINGS_FILE), &preferences)?;
    }
    Ok(preferences.settings)
}

pub fn update_sandbox_entry(dir: &Path, name: &str, changes: serde_json::Value) -> Result<Settings> {
    if !valid_name(name) {
        return Err(AppError::new(ErrorCode::InvalidSandboxName, "Ungültiger Sandbox-Name"));
    }
    update_settings(dir, |settings| {
        let default = Entry::default();
        let current = settings.entries.get(name).unwrap_or(&default);
        let updated = current.with_changes(changes)?;
        if &updated == current {
            return Ok(false);
        }
        settings.entries.insert(name.to_owned(), updated);
        Ok(true)
    })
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
