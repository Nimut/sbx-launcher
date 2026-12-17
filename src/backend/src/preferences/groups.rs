use super::storage::update_settings;
use crate::{error::Result, models::Settings};
use std::{collections::{BTreeMap, BTreeSet}, path::Path};
use uuid::Uuid;

pub fn create_group(dir: &Path, name: &str, parent: Option<&str>) -> Result<Settings> {
    update_settings(dir, |settings| {
        let id = format!("group-{}", Uuid::new_v4());
        settings.groups.insert(id.clone());
        settings.group_names.insert(id.clone(), name.trim().to_owned());
        if let Some(parent) = parent {
            settings.group_parents.insert(id, parent.to_owned());
        }
        Ok(true)
    })
}

fn group_subtree(settings: &Settings, root: &str) -> BTreeSet<String> {
    let mut children = BTreeMap::<&str, Vec<&str>>::new();
    for (child, parent) in &settings.group_parents {
        children.entry(parent).or_default().push(child);
    }

    let mut subtree = BTreeSet::new();
    let mut pending = vec![root];
    while let Some(id) = pending.pop() {
        subtree.insert(id.to_owned());
        if let Some(descendants) = children.remove(id) {
            pending.extend(descendants);
        }
    }
    subtree
}

pub fn delete_group(dir: &Path, group_id: &str) -> Result<Settings> {
    update_settings(dir, |settings| {
        if !settings.groups.contains(group_id) {
            return Ok(false);
        }

        let parent = settings.group_parents.get(group_id).cloned().unwrap_or_default();
        let removed = group_subtree(settings, group_id);
        for id in &removed {
            settings.groups.remove(id);
            settings.group_names.remove(id);
            settings.group_parents.remove(id);
        }
        for entry in settings.entries.values_mut() {
            if removed.contains(&entry.group) {
                entry.group.clone_from(&parent);
            }
        }
        Ok(true)
    })
}
