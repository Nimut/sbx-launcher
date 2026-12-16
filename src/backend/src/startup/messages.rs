//! The native startup dialog must work even when the webview fails to load.
use crate::error::{AppError, ErrorCode};

pub(super) struct DialogText {
    pub title: String,
    pub message: String,
    pub restart: &'static str,
    pub quit: &'static str,
}

pub(super) fn dialog(error: &AppError) -> DialogText {
    let (title, reason, code) = if error.code == ErrorCode::StartupTimeout {
        (
            "Startzeit überschritten",
            "Die Oberfläche konnte nicht rechtzeitig gestartet werden.",
            "STARTUP_TIMEOUT",
        )
    } else {
        (
            "Fenster konnte nicht angezeigt werden",
            "Das Hauptfenster konnte nicht angezeigt werden.",
            "WINDOW_SHOW_FAILED",
        )
    };

    DialogText {
        title: format!("SBX Launcher – {title}"),
        message: format!(
            "{reason} Starte SBX Launcher neu. Wenn der Fehler erneut auftritt, prüfe die technischen Details.\n\n\
             Technische Details ({code}):\n{}",
            error.message
        ),
        restart: "Neu starten",
        quit: "Beenden",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dialog_preserves_the_error_code_and_original_diagnostic() {
        let detail = "C:\\Tools\\{user}\nFehler beim Öffnen";
        for (code, expected) in [
            (ErrorCode::StartupTimeout, "STARTUP_TIMEOUT"),
            (ErrorCode::WindowShowFailed, "WINDOW_SHOW_FAILED"),
        ] {
            let text = dialog(&AppError::new(code, detail));
            assert!(text.message.ends_with(&format!("({expected}):\n{detail}")));
        }
    }
}
