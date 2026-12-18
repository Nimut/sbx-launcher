mod groups;
mod storage;
mod validation;

pub use groups::{create_group, delete_group};
pub use storage::{load_preferences, recreate_preferences, save_view, update_sandbox_entry};
pub use validation::validate_settings;
use validation::validate_view;

use crate::models::{ColumnSizes, Settings};
use serde::{Deserialize, Serialize};

pub(crate) const SETTINGS_FILE: &str = "settings.json";

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Theme {
    Light,
    Dark,
}

#[derive(Default, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ColumnChanges {
    pub sidebar: Option<u32>,
    pub details: Option<u32>,
    pub details_height: Option<u32>,
}

#[derive(Default, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ViewChanges {
    pub theme: Option<Theme>,
    pub columns: Option<ColumnChanges>,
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
