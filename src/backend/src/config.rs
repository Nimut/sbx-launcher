use std::sync::OnceLock;
use semver::Version;
use serde::Deserialize;
use crate::error::{AppError, Result};

#[derive(Deserialize)]
pub(crate) struct AppConfig {
    pub startup: StartupConfig,
    pub sbx: SbxConfig,
    pub layout: LayoutConfig,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct StartupConfig {
    pub show_timeout_buffer_ms: u64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SbxConfig {
    pub minimum_version: Version,
    pub query_timeout_ms: u64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct LayoutConfig {
    pub minimum_sizes: MinimumSizes,
    pub maximum_size: u32,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct MinimumSizes {
    pub sidebar: u32,
    pub details: u32,
    pub details_height: u32,
}

pub(crate) fn get() -> Result<&'static AppConfig> {
    static CONFIG: OnceLock<Result<AppConfig>> = OnceLock::new();
    CONFIG.get_or_init(|| serde_json::from_str(include_str!("../../app-config.json"))
        .map_err(|error| AppError::internal(error.to_string())))
        .as_ref().map_err(Clone::clone)
}
