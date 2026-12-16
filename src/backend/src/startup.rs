use std::sync::{Condvar, Mutex, MutexGuard};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
use crate::{config, error::{AppError, ErrorCode, Result}};

#[derive(Default)]
pub(crate) struct StartupWindow {
    phase: Mutex<StartupPhase>,
    completed: Condvar,
}

enum StartupPhase {
    Loading { inventory_started: bool, query_budget: Duration },
    Shown,
    Failed(AppError),
}

impl Default for StartupPhase {
    fn default() -> Self {
        Self::Loading { inventory_started: false, query_budget: Duration::ZERO }
    }
}

impl StartupWindow {
    pub(crate) fn begin_inventory(&self) -> impl Fn(Duration) + '_ {
        // Only the first inventory can extend startup, even if it fails before running SBX.
        let initial = self.phase.lock().is_ok_and(|mut phase| {
            let StartupPhase::Loading { inventory_started, .. } = &mut *phase else { return false; };
            if *inventory_started { return false; }
            *inventory_started = true;
            true
        });
        move |timeout| {
            if !initial { return; }
            let Ok(mut phase) = self.phase.lock() else { return; };
            if let StartupPhase::Loading { query_budget, .. } = &mut *phase {
                *query_budget = query_budget.saturating_add(timeout);
            }
        }
    }

    fn can_focus(&self) -> bool {
        // The UI thread may be handling a second launch while reveal waits for it.
        self.phase.try_lock().is_ok_and(|phase| matches!(*phase, StartupPhase::Shown))
    }

    fn reveal(&self, visible: impl FnOnce() -> bool, show: impl FnOnce() -> Result<()>) -> Result<()> {
        let mut phase = self.phase.lock().map_err(|error| show_error(error.to_string()))?;
        match &*phase {
            StartupPhase::Shown => return Ok(()),
            StartupPhase::Failed(error) => return Err(error.clone()),
            StartupPhase::Loading { .. } => (),
        }
        let result = if visible() { Ok(()) } else { show() };
        *phase = match &result {
            Ok(()) => StartupPhase::Shown,
            Err(error) => StartupPhase::Failed(error.clone()),
        };
        self.completed.notify_all();
        result
    }

    fn wait(&self, buffer: Duration) -> Result<Option<AppError>> {
        let phase = self.phase.lock().map_err(|error| show_error(error.to_string()))?;
        self.wait_locked(phase, buffer)
    }

    fn wait_locked(&self, mut phase: MutexGuard<'_, StartupPhase>, buffer: Duration) -> Result<Option<AppError>> {
        let started = Instant::now();
        loop {
            let timeout = match &*phase {
                StartupPhase::Shown => return Ok(None),
                StartupPhase::Failed(error) => return Ok(Some(error.clone())),
                StartupPhase::Loading { query_budget, .. } => buffer.saturating_add(*query_budget),
            };
            let remaining = timeout.saturating_sub(started.elapsed());
            if remaining.is_zero() {
                let error = AppError::new(ErrorCode::StartupTimeout, format!(
                    "Das Frontend hat innerhalb von {} Sekunden keine fertige Ansicht angezeigt.", timeout.as_secs_f64()));
                *phase = StartupPhase::Failed(error.clone());
                self.completed.notify_all();
                return Ok(Some(error));
            }
            // Extensions only move the deadline later. Recheck the budget on every wakeup.
            (phase, _) = self.completed.wait_timeout(phase, remaining)
                .map_err(|error| show_error(error.to_string()))?;
        }
    }
}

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
            let (title, reason, code) = if error.code == ErrorCode::StartupTimeout {
                ("Startzeit überschritten", "Die Oberfläche konnte nicht rechtzeitig gestartet werden.", "STARTUP_TIMEOUT")
            } else {
                ("Fenster konnte nicht angezeigt werden", "Das Hauptfenster konnte nicht angezeigt werden.",
                    "WINDOW_SHOW_FAILED")
            };
            handle_dialog(
                || app.dialog().message(format!(
                    "{reason} Starte SBX Launcher neu. Wenn der Fehler erneut auftritt, prüfe die technischen Details.\n\n\
                     Technische Details ({code}):\n{}", error.message))
                    .title(format!("SBX Launcher – {title}"))
                    .kind(MessageDialogKind::Error)
                    .buttons(MessageDialogButtons::OkCancelCustom("Neu starten".into(), "Beenden".into()))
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
    use super::*;
    use std::sync::{Arc, Barrier, mpsc, atomic::{AtomicUsize, Ordering}};

    fn waiting_watchdog(state: Arc<StartupWindow>, buffer: Duration) -> mpsc::Receiver<Option<AppError>> {
        let (entered, waiting) = mpsc::channel();
        let (completed, outcome) = mpsc::channel();
        std::thread::spawn(move || {
            let phase = state.phase.lock().unwrap();
            entered.send(()).unwrap();
            let result = state.wait_locked(phase, buffer).unwrap();
            let _ = completed.send(result);
        });
        waiting.recv_timeout(Duration::from_secs(2)).unwrap();
        // The worker still owns the mutex until it atomically starts waiting.
        // A subsequent reveal therefore cannot race ahead of the condvar wait.
        outcome
    }

    #[test]
    fn only_queries_from_the_first_inventory_extend_startup() {
        let state = StartupWindow::default();
        let initial = state.begin_inventory();
        let refresh = state.begin_inventory();
        let budget = || match *state.phase.lock().unwrap() {
            StartupPhase::Loading { query_budget, .. } => query_budget,
            _ => panic!("expected startup to be pending"),
        };
        assert_eq!(budget(), Duration::ZERO);
        initial(Duration::from_secs(5));
        initial(Duration::from_secs(5));
        assert_eq!(budget(), Duration::from_secs(10));
        initial(Duration::from_secs(8));
        refresh(Duration::from_secs(5));
        assert_eq!(budget(), Duration::from_secs(18));
        state.reveal(|| false, || Ok(())).unwrap();
        initial(Duration::from_secs(5));
        assert!(state.wait(Duration::ZERO).unwrap().is_none());
    }

    #[test]
    fn a_running_watchdog_honors_extensions_past_the_original_deadline() {
        let state = Arc::new(StartupWindow::default());
        let initial = state.begin_inventory();
        let outcome = waiting_watchdog(state.clone(), Duration::from_millis(100));
        initial(Duration::from_secs(5));
        assert!(matches!(outcome.recv_timeout(Duration::from_millis(200)), Err(mpsc::RecvTimeoutError::Timeout)));
        state.reveal(|| false, || Ok(())).unwrap();
        assert!(outcome.recv_timeout(Duration::from_secs(2)).unwrap().is_none());
    }

    #[test]
    fn timeout_reports_the_buffer_and_all_started_queries() {
        let state = StartupWindow::default();
        let initial = state.begin_inventory();
        initial(Duration::from_millis(10));
        initial(Duration::from_millis(20));
        let error = state.wait(Duration::from_millis(10)).unwrap().unwrap();
        assert_eq!(error.code, ErrorCode::StartupTimeout);
        assert!(error.message.contains("0.04 Sekunden"));
        initial(Duration::from_secs(5));
        assert_eq!(state.wait(Duration::ZERO).unwrap().unwrap().message, error.message);
    }

    #[test]
    fn retry_after_failed_resolution_cannot_extend_startup() {
        let state = StartupWindow::default();
        let _initial = state.begin_inventory();
        let retry = state.begin_inventory();
        retry(Duration::from_secs(5));
        assert_eq!(state.wait(Duration::ZERO).unwrap().unwrap().code, ErrorCode::StartupTimeout);
    }

    #[test]
    fn a_second_launch_can_focus_only_a_confirmed_window() {
        let state = StartupWindow::default();
        assert!(!state.can_focus());
        state.reveal(|| false, || {
            assert!(!state.can_focus());
            Ok(())
        }).unwrap();
        assert!(state.can_focus());
    }

    #[test]
    fn a_second_launch_cannot_bypass_the_startup_dialog() {
        let timeout = StartupWindow::default();
        timeout.wait(Duration::ZERO).unwrap();
        assert!(!timeout.can_focus());

        let failed = StartupWindow::default();
        failed.reveal(|| false, || Err(show_error("diagnostic"))).unwrap_err();
        assert!(!failed.can_focus());
    }

    #[test]
    fn a_startup_timeout_keeps_the_window_hidden_and_rejects_late_results() {
        let state = StartupWindow::default();
        assert_eq!(state.wait(Duration::from_millis(5)).unwrap().unwrap().code, ErrorCode::StartupTimeout);
        assert_eq!(state.reveal(|| panic!("startup was aborted"), || panic!("late show")).unwrap_err().code, ErrorCode::StartupTimeout);
    }

    #[test]
    fn waiting_watchdog_is_woken_by_successful_display_and_duplicate_requests_are_ignored() {
        let state = Arc::new(StartupWindow::default());
        let outcome = waiting_watchdog(state.clone(), Duration::from_secs(10));
        state.reveal(|| false, || Ok(())).unwrap();
        assert!(outcome.recv_timeout(Duration::from_secs(2)).unwrap().is_none());
        state.reveal(|| panic!("already shown"), || panic!("duplicate show")).unwrap();
    }

    #[test]
    fn waiting_watchdog_is_woken_immediately_by_display_failure_and_keeps_its_code() {
        let state = Arc::new(StartupWindow::default());
        let outcome = waiting_watchdog(state.clone(), Duration::from_secs(10));
        let error = state.reveal(|| false, || Err(show_error("diagnostic"))).unwrap_err();
        assert_eq!(error.code, ErrorCode::WindowShowFailed);
        assert_eq!(outcome.recv_timeout(Duration::from_secs(2)).unwrap().unwrap().code, ErrorCode::WindowShowFailed);
        assert_eq!(state.reveal(|| false, || panic!("failed display must remain blocked")).unwrap_err().code, ErrorCode::WindowShowFailed);
    }

    #[test]
    fn an_already_visible_window_needs_no_additional_show() {
        let state = StartupWindow::default();
        state.reveal(|| true, || panic!("already visible")).unwrap();
        assert!(state.wait(Duration::ZERO).unwrap().is_none());
    }

    #[test]
    fn concurrent_requests_show_the_window_once() {
        let state = Arc::new(StartupWindow::default());
        let calls = Arc::new(AtomicUsize::new(0));
        let start = Arc::new(Barrier::new(2));
        let workers: Vec<_> = (0..2).map(|_| {
            let (state, calls, start) = (state.clone(), calls.clone(), start.clone());
            std::thread::spawn(move || {
                start.wait();
                state.reveal(|| false, || { calls.fetch_add(1, Ordering::SeqCst); Ok(()) }).unwrap()
            })
        }).collect();
        for worker in workers { worker.join().unwrap(); }
        assert_eq!(calls.load(Ordering::SeqCst), 1);
    }

    #[test]
    fn a_timeout_and_ready_request_cannot_override_each_other() {
        for _ in 0..10 {
            let state = Arc::new(StartupWindow::default());
            let start = Arc::new(Barrier::new(2));
            let worker = state.clone();
            let ready_start = start.clone();
            let ready = std::thread::spawn(move || { ready_start.wait(); worker.reveal(|| false, || Ok(())) });
            let worker = state.clone();
            let deadline = std::thread::spawn(move || { start.wait(); worker.wait(Duration::ZERO).unwrap() });
            match deadline.join().unwrap() {
                Some(error) => {
                    assert_eq!(error.code, ErrorCode::StartupTimeout);
                    assert_eq!(ready.join().unwrap().unwrap_err().code, ErrorCode::StartupTimeout);
                }
                None => ready.join().unwrap().unwrap(),
            }
        }
    }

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
