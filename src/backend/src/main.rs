#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod about;
mod commands;
mod config;
mod error;
mod host_directory;
mod models;
mod paths;
mod preferences;
mod sbx;
mod startup;
mod terminal;
#[cfg(test)]
mod tests;

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| startup::focus_existing(app)))
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(
                    tauri_plugin_window_state::StateFlags::SIZE
                        | tauri_plugin_window_state::StateFlags::POSITION
                        | tauri_plugin_window_state::StateFlags::MAXIMIZED,
                )
                .build(),
        )
        .setup(|app| { startup::install(app)?; Ok(()) })
        .invoke_handler(tauri::generate_handler![
            commands::show_main_window,
            commands::inventory,
            commands::system_info,
            commands::third_party_licenses,
            commands::select_host_directory,
            commands::create_sandbox,
            commands::load_preferences,
            commands::update_sandbox_entry,
            commands::create_group,
            commands::delete_group,
            commands::save_view_preferences,
            commands::recreate_preferences,
            commands::launch_sandbox,
        ])
        .build(tauri::generate_context!())
        .expect("SBX Launcher konnte nicht gestartet werden")
        .run(|_app, _event| {
            #[cfg(target_os = "macos")]
            match _event {
                tauri::RunEvent::WindowEvent {
                    label,
                    event: tauri::WindowEvent::CloseRequested { api, .. },
                    ..
                } if label == "main" => {
                    // Keep the window available while the window-state plugin saves it on exit.
                    api.prevent_close();
                    _app.exit(0);
                }
                tauri::RunEvent::Reopen { .. } => startup::focus_existing(_app),
                _ => {}
            }
        });
}
