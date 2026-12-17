mod groups;
mod storage;
mod validation;

pub use groups::{create_group, delete_group};
pub use storage::{load_preferences, recreate_preferences, save_settings, save_view, update_sandbox_entry};
pub use validation::validate_settings;
use validation::validate_view;

use crate::models::Settings;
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
