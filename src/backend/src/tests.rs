use crate::{models::*, preferences::*, sbx::*, terminal::Action};
#[test] fn current_and_legacy_json() {
    let a = parse_list(r#"[{"name":"codex-test","agent":"codex","status":"running"}]"#).unwrap();
    let b = parse_list(r#"{"sandboxes":[{"name":"codex-test","agent":"codex","status":"running"}]}"#).unwrap();
    assert_eq!(a,b); assert_eq!(a[0].status,"running");
}
#[test] fn quiet_deduplicates_and_sorts() { let v = parse_quiet("z-test\r\na-test\r\nz-test\n").unwrap(); assert_eq!(v.len(),2); assert_eq!(v[0].name,"a-test"); }
#[test] fn rejects_injection() { for n in ["--help", "a;b", "a & b", "a\"b", "../a", "a..b", "-foo", "a ", "default"] { assert!(!valid_name(n)); assert!(Action::Start.args(n).is_err()); } }
#[test] fn rejects_invalid_shape() { assert!(parse_list("{}").is_err()); assert!(parse_list("[{\"name\":\"a;b\"}]").is_err()); assert!(parse_quiet("warning: unavailable").is_err()); }
#[test] fn rejects_unknown_group() {
    let mut s = Settings::default();
    s.entries.insert("my-project".into(), Entry { group: "Missing".into(), ..Default::default() });
    assert!(validate_settings(&s).is_err());
}
#[test] fn commands() { assert_eq!(Action::Start.text("my.project").unwrap(),"sbx run --name my.project"); assert_eq!(Action::Shell.text("my.project").unwrap(),"sbx exec -it my.project bash"); }
#[test] fn settings_roundtrip() {
    let tmp = tempfile::tempdir().unwrap(); let mut settings = Settings::default();
    settings.groups.insert("Work".into());
    settings.entries.insert("my-project".into(), Entry { group: "Work".into(), note: "Lokale Notiz".into(), favorite: true, ..Default::default() });
    save_settings(tmp.path(), settings.clone()).unwrap(); save_settings(tmp.path(), settings.clone()).unwrap();
    let loaded = load_preferences(tmp.path()).unwrap().settings; assert!(loaded.entry("my-project").favorite);
    assert_eq!(loaded.entry("my-project").note, "Lokale Notiz");
    assert_eq!(loaded.entry("my-project").group, "Work");
}

#[test]
fn subgroup_settings_roundtrip_and_validate_parents() {
    let tmp = tempfile::tempdir().unwrap();
    let mut settings = Settings::default();
    settings.groups.extend(["Work".into(), "Infra".into(), "Containers".into()]);
    settings.group_parents.insert("Infra".into(), "Work".into());
    settings.group_parents.insert("Containers".into(), "Infra".into());

    validate_settings(&settings).unwrap();
    save_settings(tmp.path(), settings.clone()).unwrap();
    let mut loaded = load_preferences(tmp.path()).unwrap().settings;
    assert_eq!(loaded.group_parents, settings.group_parents);

    loaded.group_parents.insert("Work".into(), "Containers".into());
    assert!(validate_settings(&loaded).is_err());
    loaded.group_parents.insert("Work".into(), "Missing".into());
    assert!(validate_settings(&loaded).is_err());
}

#[test]
fn group_and_view_saves_preserve_each_other() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path();
    let mut settings = Settings::default();
    settings.groups.insert("Work".into());
    let columns = ColumnSizes { sidebar: 250, details: 400, details_height: 300 };
    std::thread::scope(|scope| {
        scope.spawn(|| save_settings(path, settings).unwrap());
        scope.spawn(|| save_view(path, ViewSettings { theme: Some(Theme::Light), columns: None }).unwrap());
        scope.spawn(|| save_view(path, ViewSettings { theme: None, columns: Some(columns) }).unwrap());
    });

    assert!(save_view(path, ViewSettings {
        theme: None,
        columns: Some(ColumnSizes { sidebar: 1, ..columns }),
    }).is_err());

    let saved = load_preferences(path).unwrap();
    assert!(saved.settings.groups.contains("Work"));
    assert_eq!(saved.view, ViewSettings { theme: Some(Theme::Light), columns: Some(columns) });
}

#[test]
fn recreate_preferences_uses_only_supplied_memory_snapshot() {
    let dir = tempfile::tempdir().unwrap();
    let file = dir.path().join("settings.json");
    let mut settings = Settings::default();
    settings.groups.extend(["Work".into(), "Archive".into()]);
    settings.group_parents.insert("Archive".into(), "Work".into());
    settings.entries.insert("old-project".into(), Entry {
        group: "Archive".into(), favorite: true, label: "Remembered name".into(), note: "Remembered note".into(),
    });
    let view = ViewSettings {
        theme: Some(Theme::Dark),
        columns: Some(ColumnSizes { sidebar: 250, details: 400, details_height: 300 }),
    };
    for existing in [vec![0xff, 0x00, b'{'], br#"{"groups":["Disk only"],"entries":{"disk-only":{"note":"Never loaded"}}}"#.to_vec()] {
        std::fs::write(&file, existing).unwrap();
        recreate_preferences(dir.path(), settings.clone(), view.clone()).unwrap();
        let loaded = load_preferences(dir.path()).unwrap();
        assert_eq!(serde_json::to_value(loaded.settings).unwrap(), serde_json::to_value(&settings).unwrap());
        assert_eq!(loaded.view, view);
    }
}

#[test]
fn recreation_validates_snapshot_before_replacing_file() {
    let dir = tempfile::tempdir().unwrap();
    let file = dir.path().join("settings.json");
    let original = b"not valid JSON";
    std::fs::write(&file, original).unwrap();
    assert!(load_preferences(dir.path()).unwrap_err().contains(&file.display().to_string()));
    let mut invalid = Settings::default();
    invalid.entries.insert("invalid;name".into(), Entry::default());
    assert!(recreate_preferences(dir.path(), invalid, ViewSettings::default()).is_err());
    assert!(recreate_preferences(dir.path(), Settings::default(), ViewSettings {
        theme: Some(Theme::Light),
        columns: Some(ColumnSizes { sidebar: 1, details: 400, details_height: 300 }),
    }).is_err());
    assert_eq!(std::fs::read(&file).unwrap(), original);
}

#[test]
fn recreation_propagates_write_errors_and_can_be_retried() {
    let dir = tempfile::tempdir().unwrap();
    let file = dir.path().join("settings.json");
    std::fs::create_dir(&file).unwrap();
    let view = ViewSettings { theme: Some(Theme::Light), columns: None };
    let error = recreate_preferences(dir.path(), Settings::default(), view.clone()).unwrap_err();
    assert!(error.starts_with(&format!("{} konnte nicht gespeichert werden:", file.display())));
    assert!(file.is_dir());
    std::fs::remove_dir(&file).unwrap();
    recreate_preferences(dir.path(), Settings::default(), view.clone()).unwrap();
    assert_eq!(load_preferences(dir.path()).unwrap().view, view);
}

#[test]
fn settings_read_errors_include_path_and_prevent_overwriting_until_readable() {
    let dir = tempfile::tempdir().unwrap();
    let file = dir.path().join("settings.json");
    std::fs::create_dir(&file).unwrap();
    let expected = format!("{} konnte nicht gelesen werden:", file.display());
    assert!(load_preferences(dir.path()).unwrap_err().starts_with(&expected));
    assert!(save_settings(dir.path(), Settings::default()).unwrap_err().starts_with(&expected));
    assert!(save_view(dir.path(), ViewSettings::default()).unwrap_err().starts_with(&expected));
    assert!(file.is_dir());
    std::fs::remove_dir(&file).unwrap();
    std::fs::write(&file, br#"{"groups":["Work"]}"#).unwrap();
    assert!(load_preferences(dir.path()).unwrap().settings.groups.contains("Work"));
}
