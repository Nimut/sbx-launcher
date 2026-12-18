use tauri::Manager;
use crate::{error::{AppError, ErrorCode, Result}, models::{Sandbox, Settings}, paths, preferences::{self, Preferences, ViewChanges, ViewSettings}, sbx, startup::StartupWindow, terminal::Action};

#[tauri::command]
pub async fn show_main_window(app: tauri::AppHandle) -> Result<()> {
    tauri::async_runtime::spawn_blocking(move || crate::startup::show(&app))
        .await.map_err(|error| AppError::new(ErrorCode::WindowShowFailed, error.to_string()))?
}

#[tauri::command]
pub async fn system_info() -> Result<crate::about::SystemInfo> {
    tauri::async_runtime::spawn_blocking(crate::about::system_info)
        .await.map_err(|e| AppError::internal(e.to_string()))
}

#[tauri::command]
pub fn third_party_licenses() -> tauri::ipc::Response {
    tauri::ipc::Response::new(crate::about::LICENSES.to_owned())
}

#[tauri::command]
pub async fn inventory(app: tauri::AppHandle) -> Result<Vec<Sandbox>> {
    tauri::async_runtime::spawn_blocking(move || {
        let startup = app.state::<StartupWindow>();
        let (_, items) = sbx::list_sandboxes(startup.begin_inventory())?;
        Ok(items)
    }).await.map_err(|e| AppError::internal(e.to_string()))?
}
#[tauri::command]
pub async fn select_host_directory(window: tauri::Window, initial_directory: Option<std::path::PathBuf>) -> Result<Option<String>> {
    tauri::async_runtime::spawn_blocking(move || crate::host_directory::select(&window, initial_directory))
        .await.map_err(|e| AppError::internal(e.to_string()))?
}
#[tauri::command]
pub async fn create_sandbox(request: sbx::CreateSandbox) -> Result<()> {
    tauri::async_runtime::spawn_blocking(move || sbx::create_sandbox(request))
        .await.map_err(|e| AppError::internal(e.to_string()))?
}
#[tauri::command]
pub async fn load_preferences() -> Result<Preferences> {
    tauri::async_runtime::spawn_blocking(|| preferences::load_preferences(&paths::data_dir()?))
        .await.map_err(|error| AppError::internal(error.to_string()))?
}
#[tauri::command]
pub async fn update_sandbox_entry(name: String, changes: serde_json::Value) -> Result<Settings> {
    tauri::async_runtime::spawn_blocking(move || preferences::update_sandbox_entry(&paths::data_dir()?, &name, changes))
        .await.map_err(|error| AppError::internal(error.to_string()))?
}
#[tauri::command]
pub async fn create_group(name: String, parent: Option<String>) -> Result<Settings> {
    tauri::async_runtime::spawn_blocking(move || preferences::create_group(&paths::data_dir()?, &name, parent.as_deref()))
        .await.map_err(|error| AppError::internal(error.to_string()))?
}
#[tauri::command]
pub async fn delete_group(group_id: String) -> Result<Settings> {
    tauri::async_runtime::spawn_blocking(move || preferences::delete_group(&paths::data_dir()?, &group_id))
        .await.map_err(|error| AppError::internal(error.to_string()))?
}
#[tauri::command]
pub async fn save_view_preferences(view: ViewChanges) -> Result<()> {
    tauri::async_runtime::spawn_blocking(move || preferences::save_view(&paths::data_dir()?, view))
        .await.map_err(|error| AppError::internal(error.to_string()))?
}
#[tauri::command]
pub async fn recreate_preferences(settings: Settings, view: ViewSettings) -> Result<()> {
    tauri::async_runtime::spawn_blocking(move || preferences::recreate_preferences(&paths::data_dir()?, settings, view))
        .await.map_err(|error| AppError::internal(error.to_string()))?
}
#[tauri::command]
pub async fn launch_sandbox(name: String, kind: String) -> Result<()> {
    tauri::async_runtime::spawn_blocking(move || {
        let action = match kind.as_str() { "start" => Action::Start, "shell" => Action::Shell, _ => return Err(AppError::new(ErrorCode::InvalidAction, "Unbekannte Aktion")) };
        action.args(&name)?;
        let (executable, items) = sbx::list_sandboxes(|_| {})?;
        if !items.iter().any(|x| x.name == name) {
            return Err(AppError::new(ErrorCode::SandboxMissing, "Sandbox existiert nicht mehr. Bitte aktualisieren.")
                .with_sbx_path(&executable));
        }
        action.launch(&executable, &name).map_err(|error| error.with_sbx_path(&executable))
    }).await.map_err(|e| AppError::internal(e.to_string()))?
}
