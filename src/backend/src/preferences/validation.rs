use super::ViewSettings;
use crate::{
    error::{AppError, ErrorCode, Result},
    models::{valid_name, Settings},
};
use std::collections::BTreeSet;

const MAX_GROUP_NAME_BYTES: usize = 240;
const MAX_DISPLAY_NAME_BYTES: usize = 300;
const MAX_NOTE_BYTES: usize = 12_000;

pub fn validate_settings(settings: &Settings) -> Result<()> {
    if settings.groups.len() > 2_000 || settings.entries.len() > 10_000 {
        return Err(AppError::validation("Zu viele Einträge"));
    }
    validate_groups(settings)?;
    validate_group_hierarchy(settings)?;
    validate_entries(settings)
}

fn valid_short_text(text: &str, max_bytes: usize) -> bool {
    text.len() <= max_bytes && !text.chars().any(char::is_control)
}

fn valid_group_id(id: &str) -> bool {
    let Some(value) = id.strip_prefix("group-") else { return false };
    value.len() == 36 && uuid::Uuid::try_parse(value).is_ok_and(|uuid| {
        uuid.get_version_num() == 4 && uuid.get_variant() == uuid::Variant::RFC4122
    })
}

fn validate_groups(settings: &Settings) -> Result<()> {
    if settings.groups.iter().ne(settings.group_names.keys()) {
        return Err(AppError::validation("Gruppen und Gruppennamen stimmen nicht überein"));
    }
    for (id, name) in &settings.group_names {
        if !valid_group_id(id) {
            return Err(AppError::validation("Ungültige Gruppen-ID"));
        }
        if name.trim().is_empty() || !valid_short_text(name, MAX_GROUP_NAME_BYTES) {
            return Err(AppError::validation("Ungültiger Gruppenname"));
        }
    }
    Ok(())
}

fn validate_group_hierarchy(settings: &Settings) -> Result<()> {
    let mut siblings = BTreeSet::new();
    for (id, name) in &settings.group_names {
        let parent = settings.group_parents.get(id).map(String::as_str).unwrap_or("");
        if !siblings.insert((parent, name)) {
            return Err(AppError::new(
                ErrorCode::GroupNameConflict,
                "Gruppenname unter dieser übergeordneten Gruppe bereits vorhanden",
            ));
        }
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
    Ok(())
}

fn validate_entries(settings: &Settings) -> Result<()> {
    for (name, entry) in &settings.entries {
        if !valid_name(name)
            || !valid_short_text(&entry.label, MAX_DISPLAY_NAME_BYTES)
            || entry.note.len() > MAX_NOTE_BYTES
        {
            return Err(AppError::validation("Ungültige Einstellungen"));
        }
        if !entry.group.is_empty() && !settings.groups.contains(&entry.group) {
            return Err(AppError::validation("Gruppe existiert nicht"));
        }
    }
    Ok(())
}

pub(super) fn validate_view(view: &ViewSettings) -> Result<()> {
    if let Some(sizes) = view.columns {
        let layout = &crate::config::get()?.layout;
        let minimum = &layout.minimum_sizes;
        for (value, minimum) in [
            (sizes.sidebar, minimum.sidebar),
            (sizes.details, minimum.details),
            (sizes.details_height, minimum.details_height),
        ] {
            if !(minimum..=layout.maximum_size).contains(&value) {
                return Err(AppError::validation("Ungültige Spaltengrößen"));
            }
        }
    }
    Ok(())
}
