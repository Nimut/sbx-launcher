use crate::{error::{AppError, ErrorCode, Result}, models::{Sandbox, Settings}, preferences::{self, Preferences, ViewSettings}, sbx, terminal::Action};

#[tauri::command]
pub async fn show_main_window(app: tauri::AppHandle) -> Result<()> {
    tauri::async_runtime::spawn_blocking(move || crate::startup::show(&app))
        .await.map_err(|error| AppError::new(ErrorCode::WindowShowFailed, error.to_string()))?
}

#[tauri::command]
pub async fn inventory() -> Result<Vec<Sandbox>> {
    tauri::async_runtime::spawn_blocking(sbx::list_sandboxes).await.map_err(|e| AppError::internal(e.to_string()))?
}
#[tauri::command]
pub async fn load_preferences() -> Result<Preferences> {
    tauri::async_runtime::spawn_blocking(|| preferences::load_preferences(&preferences::data_dir()?))
        .await.map_err(|error| AppError::internal(error.to_string()))?
}
#[tauri::command]
pub async fn save_preferences(settings: Settings) -> Result<()> {
    tauri::async_runtime::spawn_blocking(move || preferences::save_settings(&preferences::data_dir()?, settings))
        .await.map_err(|error| AppError::internal(error.to_string()))?
}
#[tauri::command]
pub async fn save_view_preferences(view: ViewSettings) -> Result<()> {
    tauri::async_runtime::spawn_blocking(move || preferences::save_view(&preferences::data_dir()?, view))
        .await.map_err(|error| AppError::internal(error.to_string()))?
}
#[tauri::command]
pub async fn recreate_preferences(settings: Settings, view: ViewSettings) -> Result<()> {
    tauri::async_runtime::spawn_blocking(move || preferences::recreate_preferences(&preferences::data_dir()?, settings, view))
        .await.map_err(|error| AppError::internal(error.to_string()))?
}
#[tauri::command]
pub async fn launch_sandbox(name: String, kind: String) -> Result<()> {
    tauri::async_runtime::spawn_blocking(move || {
        let action = match kind.as_str() { "start" => Action::Start, "shell" => Action::Shell, _ => return Err(AppError::new(ErrorCode::InvalidAction, "Unbekannte Aktion")) };
        action.args(&name)?;
        let executable = sbx::sbx_executable()?;
        if !sbx::list_sandboxes_using(&executable)?.iter().any(|x| x.name == name) {
            return Err(AppError::new(ErrorCode::SandboxMissing, "Sandbox existiert nicht mehr. Bitte aktualisieren.")
                .with_sbx_path(&executable));
        }
        action.launch(&executable, &name).map_err(|error| error.with_sbx_path(&executable))
    }).await.map_err(|e| AppError::internal(e.to_string()))?
}
