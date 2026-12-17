use super::storage::update_settings;
use crate::{error::Result, models::Settings};
use std::path::Path;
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
