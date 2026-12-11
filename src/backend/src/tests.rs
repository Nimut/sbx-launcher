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
    let loaded = load_preferences(tmp.path(), ViewSettings::default()).unwrap().settings; assert!(loaded.entry("my-project").favorite);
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
    let mut loaded = load_preferences(tmp.path(), ViewSettings::default()).unwrap().settings;
    assert_eq!(loaded.group_parents, settings.group_parents);

    loaded.group_parents.insert("Work".into(), "Containers".into());
    assert!(validate_settings(&loaded).is_err());
    loaded.group_parents.insert("Work".into(), "Missing".into());
    assert!(validate_settings(&loaded).is_err());
}

#[test]
fn migrates_groups_and_view_once() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path();
    let legacy_groups = r#"{"groups":["Work"],"groupParents":{"Infra":"Work"},"entries":{"my-project":{"group":"Infra","favorite":true}}}"#;
    std::fs::write(path.join("groups.json"), legacy_groups).unwrap();
    let columns = ColumnSizes { sidebar: 250, details: 400, details_height: 300 };
    let legacy_view = ViewSettings { theme: Some(Theme::Dark), columns: Some(columns) };

    let migrated = load_preferences(path, legacy_view.clone()).unwrap();
    assert!(migrated.settings.entry("my-project").favorite);
    assert_eq!(migrated.settings.group_parents["Infra"], "Work");
    assert_eq!(migrated.view, legacy_view);
    assert_eq!(std::fs::read_to_string(path.join("groups.json")).unwrap(), legacy_groups);

    let reopened = load_preferences(path, ViewSettings { theme: Some(Theme::Light), columns: None }).unwrap();
    assert_eq!(reopened.view, legacy_view);
    assert!(path.join("settings.json").is_file());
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

    let saved = load_preferences(path, ViewSettings::default()).unwrap();
    assert!(saved.settings.groups.contains("Work"));
    assert_eq!(saved.view, ViewSettings { theme: Some(Theme::Light), columns: Some(columns) });
}
