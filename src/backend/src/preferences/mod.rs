mod storage;

pub use storage::{load_preferences, recreate_preferences, save_settings, save_view};

use crate::{error::{AppError, Result}, models::{valid_name, Settings}};
use serde::{Deserialize, Serialize};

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
