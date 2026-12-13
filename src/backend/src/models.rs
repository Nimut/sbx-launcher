use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

pub type Result<T> = std::result::Result<T, String>;

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Sandbox {
    pub name: String,
    pub agent: String,
    pub status: String,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Entry {
    pub group: String,
    pub favorite: bool,
    pub label: String,
    pub note: String,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    pub groups: BTreeSet<String>,
    pub entries: BTreeMap<String, Entry>,
    #[serde(rename = "groupParents", skip_serializing_if = "BTreeMap::is_empty")]
    pub group_parents: BTreeMap<String, String>,
    #[serde(rename = "groupNames", skip_serializing_if = "BTreeMap::is_empty")]
    pub group_names: BTreeMap<String, String>,
}

impl Settings {
    pub fn entry(&self, name: &str) -> Entry {
        self.entries.get(name).cloned().unwrap_or_default()
    }
}

// Only documented local sandbox names are accepted as command arguments.
pub fn valid_name(name: &str) -> bool {
    (2..=63).contains(&name.len()) && name.split('.').all(|part| {
        !part.is_empty() && part.as_bytes()[0].is_ascii_alphanumeric()
            && part.as_bytes()[part.len()-1].is_ascii_alphanumeric()
            && part.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
    }) && !name.eq_ignore_ascii_case("default")
}

