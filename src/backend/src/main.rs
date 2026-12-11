#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod commands;
mod models;
mod preferences;
mod sbx;
mod terminal;
#[cfg(test)]
mod tests;

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_clipboard_manager::init())
        .invoke_handler(tauri::generate_handler![commands::inventory, commands::load_preferences, commands::save_preferences, commands::launch_sandbox])
        .run(tauri::generate_context!())
        .expect("SBX Launcher konnte nicht gestartet werden");
}
