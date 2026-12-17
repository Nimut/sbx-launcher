use crate::error::{AppError, Result};
use std::path::PathBuf;
use tauri_plugin_dialog::{DialogExt, FilePath};

pub fn select(window: &tauri::Window, initial_directory: Option<PathBuf>) -> Result<Option<String>> {
    let mut dialog = window.dialog().file().set_parent(window).set_title("Ordner auswählen");
    if let Some(dir) = initial_directory.filter(|path| path.is_absolute() && path.is_dir()) {
        dialog = dialog.set_directory(dir);
    }
    selected_path(dialog.blocking_pick_folder())
}

fn selected_path(selection: Option<FilePath>) -> Result<Option<String>> {
    let Some(folder) = selection else { return Ok(None); };
    let path = folder.simplified().into_path().map_err(|error| AppError::internal(error.to_string()))?;
    let path = path.into_os_string().into_string()
        .map_err(|_| AppError::internal("Der ausgewählte Ordnerpfad lässt sich nicht als Text darstellen."))?;
    Ok(Some(path))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cancelling_returns_no_directory() {
        assert_eq!(selected_path(None).unwrap(), None);
    }

    #[test]
    fn preserves_spaces_and_unicode_in_the_selected_directory() {
        let dir = tempfile::tempdir().unwrap();
        let folder = dir.path().join("Büro & 日本語");
        let selected = selected_path(Some(FilePath::Path(folder.clone()))).unwrap();
        assert_eq!(selected.as_deref(), folder.to_str());
    }
}
