mod messages;
mod state;

pub(crate) use state::StartupWindow;

use std::time::Duration;
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
use crate::{config, error::{AppError, ErrorCode, Result}};

fn show_error(message: impl Into<String>) -> AppError {
    AppError::new(ErrorCode::WindowShowFailed, message)
}

pub(crate) fn focus_existing(app: &AppHandle) {
    // The single-instance plugin can receive a launch even before setup has run.
    if !app.try_state::<StartupWindow>().is_some_and(|state| state.can_focus()) {
        return;
    }
    if let Some(window) = app.get_webview_window("main") {
        if window.is_minimized().unwrap_or(false) {
            let _ = window.unminimize();
        }
        let _ = window.set_focus();
    }
}

pub(crate) fn show(app: &AppHandle) -> Result<()> {
    let window = app.get_webview_window("main");
    app.state::<StartupWindow>().reveal(
        || window.as_ref().is_some_and(|window| window.is_visible().unwrap_or(false)),
        || {
            let window = window.as_ref().ok_or_else(|| show_error("Das Hauptfenster ist nicht verfügbar."))?;
            window.show().map_err(|error| show_error(error.to_string()))?;
            if window.is_visible().map_err(|error| show_error(error.to_string()))? { Ok(()) }
            else { Err(show_error("Das Hauptfenster ist nach dem Anzeigen weiterhin verborgen.")) }
        },
    )
}

pub(crate) fn install(app: &tauri::App) -> Result<()> {
    let buffer = Duration::from_millis(config::get()?.startup.show_timeout_buffer_ms);
    app.manage(StartupWindow::default());
    let app = app.handle().clone();
    std::thread::Builder::new().name("startup-window".into()).spawn(move || {
        let issue = app.state::<StartupWindow>().wait(buffer).unwrap_or_else(|error| Some(error));
        if let Some(error) = issue {
            let text = messages::dialog(&error);
            handle_dialog(
                || app.dialog().message(text.message)
                    .title(text.title)
                    .kind(MessageDialogKind::Error)
                    .buttons(MessageDialogButtons::OkCancelCustom(text.restart.into(), text.quit.into()))
                    .blocking_show(),
                || app.restart(),
                || app.exit(1),
            );
        }
    }).map_err(|error| show_error(error.to_string()))?;
    Ok(())
}

fn handle_dialog(choose_restart: impl FnOnce() -> bool, restart: impl FnOnce(), exit: impl FnOnce()) {
    if choose_restart() { restart(); } else { exit(); }
}

#[cfg(test)]
mod tests {
    use super::handle_dialog;
    use std::sync::Mutex;

    #[test]
    fn restart_is_executed_only_after_the_user_chooses_it() {
        let events = Mutex::new(Vec::new());
        handle_dialog(|| { events.lock().unwrap().push("dialog"); true },
            || events.lock().unwrap().push("restart"), || panic!("unexpected exit"));
        assert_eq!(*events.lock().unwrap(), ["dialog", "restart"]);
    }

    #[test]
    fn exit_or_dismissal_of_the_dialog_terminates_without_restart() {
        let events = Mutex::new(Vec::new());
        handle_dialog(|| { events.lock().unwrap().push("dialog"); false },
            || panic!("unexpected restart"), || events.lock().unwrap().push("exit"));
        assert_eq!(*events.lock().unwrap(), ["dialog", "exit"]);
    }
}
