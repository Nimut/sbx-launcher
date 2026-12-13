use crate::{models::{Sandbox, Settings}, preferences::{self, Preferences, ViewSettings}, sbx, terminal::Action};

#[tauri::command]
pub async fn inventory() -> Result<Vec<Sandbox>, String> {
    tauri::async_runtime::spawn_blocking(sbx::list_sandboxes).await.map_err(|e| e.to_string())?
}
#[tauri::command]
pub fn load_preferences() -> Result<Preferences, String> {
    preferences::load_preferences(&preferences::data_dir()?)
}
#[tauri::command]
pub fn save_preferences(settings: Settings) -> Result<(), String> {
    preferences::save_settings(&preferences::data_dir()?, settings)
}
#[tauri::command]
pub fn save_view_preferences(view: ViewSettings) -> Result<(), String> {
    preferences::save_view(&preferences::data_dir()?, view)
}
#[tauri::command]
pub fn recreate_preferences(settings: Settings, view: ViewSettings) -> Result<(), String> {
    preferences::recreate_preferences(&preferences::data_dir()?, settings, view)
}
#[tauri::command]
pub async fn launch_sandbox(name: String, kind: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let action = match kind.as_str() { "start" => Action::Start, "shell" => Action::Shell, _ => return Err("Unbekannte Aktion".into()) };
        action.args(&name)?;
        if !sbx::list_sandboxes()?.iter().any(|x| x.name == name) { return Err("Sandbox existiert nicht mehr. Bitte aktualisieren.".into()); }
        action.launch(&name)
    }).await.map_err(|e| e.to_string())?
}
