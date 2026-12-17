use crate::error::AppError;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeMap, BTreeSet};

pub use crate::error::Result;

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Sandbox {
    pub name: String,
    pub agent: String,
    pub status: String,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Entry {
    pub group: String,
    pub favorite: bool,
    pub label: String,
    pub note: String,
}

impl Entry {
    pub fn with_changes(&self, changes: Value) -> Result<Self> {
        let Value::Object(changes) = changes else {
            return Err(AppError::validation("Änderungen müssen ein JSON-Objekt sein"));
        };
        let mut entry = serde_json::to_value(self).map_err(|error| AppError::internal(error.to_string()))?;
        for (field, value) in changes {
            let target = entry.get_mut(&field)
                .ok_or_else(|| AppError::validation(format!("Unbekanntes Feld im Sandbox-Eintrag: {field}")))?;
            *target = value;
        }
        serde_json::from_value(entry).map_err(|error| AppError::validation(error.to_string()))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ColumnSizes {
    pub sidebar: u32,
    pub details: u32,
    pub details_height: u32,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    pub groups: BTreeSet<String>,
    pub entries: BTreeMap<String, Entry>,
    #[serde(rename = "groupParents", skip_serializing_if = "BTreeMap::is_empty")]
    pub group_parents: BTreeMap<String, String>,
    #[serde(rename = "groupNames")]
    pub group_names: BTreeMap<String, String>,
}

// Only documented local sandbox names are accepted as command arguments.
pub fn valid_name(name: &str) -> bool {
    (2..=63).contains(&name.len()) && name.split('.').all(|part| {
        !part.is_empty() && part.as_bytes()[0].is_ascii_alphanumeric()
            && part.as_bytes()[part.len()-1].is_ascii_alphanumeric()
            && part.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
    }) && !name.eq_ignore_ascii_case("default")
}

