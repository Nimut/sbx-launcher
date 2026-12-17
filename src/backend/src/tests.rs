use crate::{error::ErrorCode, models::*, preferences::*, sbx::*, terminal::Action};
use serde_json::json;

const WEB: &str = "group-00000000-0000-4000-8000-000000000001";
const WEB_BACKEND: &str = "group-00000000-0000-4000-8000-000000000002";
const WEB_API: &str = "group-00000000-0000-4000-8000-000000000006";
const WEB_API_AUTH: &str = "group-00000000-0000-4000-8000-000000000007";
const DESKTOP: &str = "group-00000000-0000-4000-8000-000000000003";
const DESKTOP_BACKEND: &str = "group-00000000-0000-4000-8000-000000000005";

fn settings_with_groups(groups: &[(&str, &str)]) -> Settings {
    let mut settings = Settings::default();
    for &(id, name) in groups {
        settings.groups.insert(id.into());
        settings.group_names.insert(id.into(), name.into());
    }
    settings
}

#[test] fn current_and_legacy_json() {
    let a = parse_list(r#"[{"name":"codex-test","agent":"codex","status":"running"}]"#).unwrap();
    let b = parse_list(r#"{"sandboxes":[{"name":"codex-test","agent":"codex","status":"running"}]}"#).unwrap();
    assert_eq!(a,b); assert_eq!(a[0].status,"running");
}
#[test] fn rejects_injection() { for n in ["--help", "a;b", "a & b", "a\"b", "../a", "a..b", "-foo", "a ", "default"] { assert!(!valid_name(n)); assert!(Action::Start.args(n).is_err()); } }
#[test] fn rejects_invalid_shape() { assert!(parse_list("{}").is_err()); assert!(parse_list("[{\"name\":\"a;b\"}]").is_err()); }
#[test] fn rejects_unknown_group() {
    let mut s = Settings::default();
    s.entries.insert("my-project".into(), Entry { group: WEB.into(), ..Default::default() });
    assert!(validate_settings(&s).is_err());
}
#[test]
fn start_and_shell_arguments() {
    assert_eq!(Action::Start.args("my.project").unwrap(), ["run", "--name", "my.project"]);
    assert_eq!(Action::Shell.args("my.project").unwrap(), ["exec", "-it", "my.project", "bash"]);
}

#[test]
fn invalid_sandbox_names_have_a_stable_error_code() {
    assert_eq!(Action::Start.args("invalid;name").unwrap_err().code, ErrorCode::InvalidSandboxName);
    assert_eq!(Action::Shell.args("invalid;name").unwrap_err().code, ErrorCode::InvalidSandboxName);
}

#[test]
fn corrupt_settings_keep_their_code_during_load_and_updates() {
    let dir = tempfile::tempdir().unwrap();
    let file = dir.path().join("settings.json");
    let original = b"not JSON";
    std::fs::write(&file, original).unwrap();
    assert_eq!(load_preferences(dir.path()).unwrap_err().code, ErrorCode::PreferencesInvalid);
    assert_eq!(update_sandbox_entry(dir.path(), "my-project", json!({"favorite": true})).unwrap_err().code, ErrorCode::PreferencesInvalid);
    assert_eq!(create_group(dir.path(), "Web", None).unwrap_err().code, ErrorCode::PreferencesInvalid);
    assert_eq!(delete_group(dir.path(), WEB).unwrap_err().code, ErrorCode::PreferencesInvalid);
    assert_eq!(save_view(dir.path(), ViewChanges::default()).unwrap_err().code, ErrorCode::PreferencesInvalid);
    assert_eq!(std::fs::read(file).unwrap(), original);
}

#[test]
fn successive_sandbox_updates_roundtrip_with_their_group() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path();
    let settings = create_group(path, "Web", None).unwrap();
    let id = settings.groups.first().unwrap();
    update_sandbox_entry(path, "my-project", json!({"group": id, "note": "Lokale Notiz"})).unwrap();
    update_sandbox_entry(path, "my-project", json!({"favorite": true})).unwrap();
    let loaded = load_preferences(path).unwrap().settings;
    let entry = &loaded.entries["my-project"];
    assert!(entry.favorite);
    assert_eq!(entry.note, "Lokale Notiz");
    assert_eq!(&entry.group, id);
    assert_eq!(loaded.group_names[id], "Web");
}

#[test]
fn sandbox_move_preserves_the_latest_entry_other_sandboxes_and_view() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path();
    let mut settings = settings_with_groups(&[(WEB, "Web"), (DESKTOP, "Desktop")]);
    settings.entries.insert("other-project".into(), Entry { group: DESKTOP.into(), ..Default::default() });
    let view = ViewSettings { theme: Some(Theme::Dark), ..Default::default() };
    recreate_preferences(path, settings, view.clone()).unwrap();

    update_sandbox_entry(path, "my-project", json!({
        "group": DESKTOP, "label": "Projekt", "favorite": true, "note": "Neue Notiz"
    })).unwrap();
    let mut expected = load_preferences(path).unwrap().settings;
    expected.entries.get_mut("my-project").unwrap().group = WEB.into();
    let result = update_sandbox_entry(path, "my-project", json!({"group": WEB})).unwrap();
    let saved = load_preferences(path).unwrap();
    assert_eq!(json!(result), json!(expected));
    assert_eq!(json!(saved.settings), json!(expected));
    assert_eq!(saved.view, view);
}

#[test]
fn sandbox_updates_distinguish_omitted_fields_from_empty_strings_and_false() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path();
    let settings = create_group(path, "Web", None).unwrap();
    update_sandbox_entry(path, "my-project", json!({
        "group": settings.groups.first().unwrap(), "label": "Projekt", "favorite": true, "note": "Notiz"
    })).unwrap();
    update_sandbox_entry(path, "my-project", json!({"group": "", "favorite": false, "note": ""})).unwrap();
    let saved = load_preferences(path).unwrap();
    assert_eq!(saved.settings.entries["my-project"], Entry { label: "Projekt".into(), ..Default::default() });
}

#[test]
fn invalid_sandbox_updates_leave_the_file_untouched() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path();
    let file = path.join("settings.json");
    update_sandbox_entry(path, "my-project", json!({"note": "Original"})).unwrap();
    let original = std::fs::read(&file).unwrap();
    for changes in [
        json!({"note": "Geändert", "favourite": true}),
        json!({"favorite": "false"}),
        json!({"note": null}),
        json!({"group": WEB}),
        json!({"label": "a\nb"}),
        json!([]),
    ] {
        let error = update_sandbox_entry(path, "my-project", changes).unwrap_err();
        assert_eq!(error.code, ErrorCode::ValidationFailed);
        assert_eq!(std::fs::read(&file).unwrap(), original);
    }
    let error = update_sandbox_entry(path, "invalid;name", json!({"note": "Notiz"})).unwrap_err();
    assert_eq!(error.code, ErrorCode::InvalidSandboxName);
    assert_eq!(std::fs::read(file).unwrap(), original);
}

#[test]
fn unchanged_sandbox_updates_do_not_create_or_rewrite_settings() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path();
    let file = path.join("settings.json");
    let result = update_sandbox_entry(path, "my-project", json!({"group": ""})).unwrap();
    assert!(result.entries.is_empty());
    assert!(!file.exists());

    // A write would replace this compact JSON with the formatted representation.
    let original = br#"{"entries":{"my-project":{"note":"Original"}}}"#;
    std::fs::write(&file, original).unwrap();
    for changes in [json!({}), json!({"note": "Original"})] {
        let result = update_sandbox_entry(path, "my-project", changes).unwrap();
        assert_eq!(result.entries["my-project"].note, "Original");
        assert_eq!(std::fs::read(&file).unwrap(), original);
    }
}

#[test]
fn concurrent_sandbox_updates_preserve_both_fields() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path();
    std::thread::scope(|scope| {
        scope.spawn(|| update_sandbox_entry(path, "my-project", json!({"note": "Notiz"})).unwrap());
        scope.spawn(|| update_sandbox_entry(path, "my-project", json!({"favorite": true})).unwrap());
    });
    let saved = load_preferences(path).unwrap();
    assert_eq!(saved.settings.entries["my-project"].note, "Notiz");
    assert!(saved.settings.entries["my-project"].favorite);
}

#[test]
fn maximum_frontend_text_inputs_survive_saving_and_loading() {
    let config: serde_json::Value = serde_json::from_str(include_str!("../../app-config.json")).unwrap();
    // One UTF-16 code unit in the editor, three UTF-8 bytes on disk.
    let input = |field: &str| "界".repeat(config["inputLimits"][field].as_u64().unwrap() as usize);
    let group_name = input("groupName");
    let label = input("displayName");
    let note = input("note");

    let dir = tempfile::tempdir().unwrap();
    let settings = create_group(dir.path(), &group_name, None).unwrap();
    let id = settings.groups.first().unwrap();
    update_sandbox_entry(dir.path(), "my-project", json!({
        "group": id, "label": label, "note": note
    })).unwrap();
    let loaded = load_preferences(dir.path()).unwrap().settings;
    assert_eq!(loaded.group_names[id], group_name);
    let entry = &loaded.entries["my-project"];
    assert_eq!(entry.label, label);
    assert_eq!(entry.note, note);
}

#[test]
fn creating_groups_preserves_existing_assignments_and_allows_equal_names_in_other_branches() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path();
    let mut original = settings_with_groups(&[(WEB, "Web"), (WEB_BACKEND, "Backend"), (DESKTOP, "Desktop")]);
    original.group_parents.insert(WEB_BACKEND.into(), WEB.into());
    original.entries.insert("my-project".into(), Entry { group: WEB_BACKEND.into(), ..Default::default() });
    recreate_preferences(path, original.clone(), ViewSettings::default()).unwrap();

    let next = create_group(path, "  Backend  ", Some(DESKTOP)).unwrap();
    let id = next.groups.difference(&original.groups).next().unwrap();
    assert_eq!(next.group_names[id], "Backend");
    assert_eq!(next.group_parents[id], DESKTOP);
    assert_eq!(next.entries, original.entries);
    assert_eq!(json!(next), json!(load_preferences(path).unwrap().settings));
    create_group(path, "Web", Some(WEB)).unwrap();
    create_group(path, "Backend", None).unwrap();
}

#[test]
fn invalid_group_creation_never_replaces_the_saved_settings() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path();
    let settings = create_group(path, "Web", None).unwrap();
    let parent = settings.groups.first().unwrap().as_str();
    create_group(path, "Backend", Some(parent)).unwrap();
    let file = path.join("settings.json");
    let original = std::fs::read(&file).unwrap();
    for (name, parent, code) in [
        (" Web ", None, ErrorCode::GroupNameConflict),
        ("Backend", Some(parent), ErrorCode::GroupNameConflict),
        ("Tools", Some(DESKTOP), ErrorCode::ValidationFailed),
        ("  ", None, ErrorCode::ValidationFailed),
    ] {
        assert_eq!(create_group(path, name, parent).unwrap_err().code, code);
        assert_eq!(std::fs::read(&file).unwrap(), original);
    }
}

#[test]
fn deleting_a_branch_moves_all_its_sandboxes_and_preserves_same_named_groups_elsewhere() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path();
    let mut settings = settings_with_groups(&[
        (WEB, "Web"), (WEB_BACKEND, "Backend"), (WEB_API, "API"), (WEB_API_AUTH, "Auth"),
        (DESKTOP, "Desktop"), (DESKTOP_BACKEND, "Backend"),
    ]);
    settings.group_parents.insert(WEB_BACKEND.into(), WEB.into());
    settings.group_parents.insert(WEB_API.into(), WEB_BACKEND.into());
    settings.group_parents.insert(WEB_API_AUTH.into(), WEB_API.into());
    settings.group_parents.insert(DESKTOP_BACKEND.into(), DESKTOP.into());
    for (name, group) in [
        ("direct", WEB_BACKEND), ("nested", WEB_API), ("deeply-nested", WEB_API_AUTH), ("other", DESKTOP_BACKEND),
    ] {
        settings.entries.insert(name.into(), Entry {
            group: group.into(), label: name.into(), favorite: true, note: "Notiz".into(),
        });
    }
    let view = ViewSettings { theme: Some(Theme::Dark), ..Default::default() };
    recreate_preferences(path, settings.clone(), view.clone()).unwrap();

    let mut expected = settings_with_groups(&[(WEB, "Web"), (DESKTOP, "Desktop"), (DESKTOP_BACKEND, "Backend")]);
    expected.group_parents.insert(DESKTOP_BACKEND.into(), DESKTOP.into());
    expected.entries = settings.entries;
    for name in ["direct", "nested", "deeply-nested"] {
        expected.entries.get_mut(name).unwrap().group = WEB.into();
    }
    let result = delete_group(path, WEB_BACKEND).unwrap();
    let saved = load_preferences(path).unwrap();
    assert_eq!(json!(result), json!(expected));
    assert_eq!(json!(saved.settings), json!(expected));
    assert_eq!(saved.view, view);
}

#[test]
fn deleting_a_root_uses_the_latest_assignments_and_keeps_recreated_groups_distinct() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path();
    let root = create_group(path, "Web", None).unwrap();
    let id = root.groups.first().unwrap();
    let branch = create_group(path, "API", Some(id)).unwrap();
    let child = branch.group_parents.keys().next().unwrap();
    update_sandbox_entry(path, "my-project", json!({"group": child, "note": "Aktuell"})).unwrap();
    let cleared = delete_group(path, id).unwrap();
    assert!(cleared.groups.is_empty());
    assert!(cleared.group_names.is_empty());
    assert!(cleared.group_parents.is_empty());
    assert_eq!(cleared.entries["my-project"], Entry { note: "Aktuell".into(), ..Default::default() });

    let recreated = create_group(path, "Web", None).unwrap();
    assert!(!recreated.groups.contains(id));
    let unchanged = delete_group(path, id).unwrap();
    assert_eq!(json!(unchanged), json!(recreated));
    assert_eq!(json!(load_preferences(path).unwrap().settings), json!(recreated));
}

#[test]
fn subgroup_settings_roundtrip_and_validate_parents() {
    let tmp = tempfile::tempdir().unwrap();
    let mut settings = settings_with_groups(&[(WEB, "Web"), (WEB_BACKEND, "Backend"), (WEB_API, "API")]);
    settings.group_parents.insert(WEB_BACKEND.into(), WEB.into());
    settings.group_parents.insert(WEB_API.into(), WEB_BACKEND.into());

    validate_settings(&settings).unwrap();
    recreate_preferences(tmp.path(), settings.clone(), ViewSettings::default()).unwrap();
    let mut loaded = load_preferences(tmp.path()).unwrap().settings;
    assert_eq!(loaded.group_parents, settings.group_parents);

    loaded.group_parents.insert(WEB.into(), WEB_API.into());
    assert!(validate_settings(&loaded).is_err());
    loaded.group_parents.insert(WEB.into(), DESKTOP.into());
    assert!(validate_settings(&loaded).is_err());
}

#[test]
fn partial_layout_changes_use_defaults_only_for_the_first_save() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path();
    let defaults = crate::config::get().unwrap().layout.default_sizes;
    let save = |changes| save_view(path, serde_json::from_value(changes).unwrap()).unwrap();
    save(json!({"columns": {"details": 460}}));
    let first = load_preferences(path).unwrap().view;
    assert_eq!(first.columns, Some(ColumnSizes { details: 460, ..defaults }));

    save(json!({"columns": {"sidebar": 194, "detailsHeight": 350}}));
    save(json!({"columns": {"sidebar": defaults.sidebar}}));
    save(json!({"theme": "light"}));
    let saved = load_preferences(path).unwrap().view;
    assert_eq!(saved.columns, Some(ColumnSizes { sidebar: defaults.sidebar, details: 460, details_height: 350 }));
    assert_eq!(saved.theme, Some(Theme::Light));
}

#[test]
fn group_and_view_saves_preserve_each_other() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path();
    let columns = ColumnSizes { sidebar: 250, details: 400, details_height: 300 };
    std::thread::scope(|scope| {
        scope.spawn(|| create_group(path, "Web", None).unwrap());
        scope.spawn(|| save_view(path, ViewChanges { theme: Some(Theme::Light), columns: None }).unwrap());
        for update in [json!({"sidebar": 250}), json!({"details": 400}), json!({"detailsHeight": 300})] {
            scope.spawn(move || {
                let changes = serde_json::from_value(json!({"columns": update})).unwrap();
                save_view(path, changes).unwrap();
            });
        }
    });

    let invalid = serde_json::from_value(json!({"theme": "dark", "columns": {"sidebar": 1}})).unwrap();
    assert_eq!(save_view(path, invalid).unwrap_err().code, ErrorCode::ValidationFailed);

    let saved = load_preferences(path).unwrap();
    assert_eq!(saved.settings.group_names.values().next().unwrap(), "Web");
    assert_eq!(saved.view, ViewSettings { theme: Some(Theme::Light), columns: Some(columns) });
}

#[test]
fn recreate_preferences_uses_only_supplied_memory_snapshot() {
    let dir = tempfile::tempdir().unwrap();
    let file = dir.path().join("settings.json");
    let mut settings = settings_with_groups(&[(WEB, "Web"), (WEB_BACKEND, "Backend")]);
    settings.group_parents.insert(WEB_BACKEND.into(), WEB.into());
    settings.entries.insert("old-project".into(), Entry {
        group: WEB_BACKEND.into(), favorite: true, label: "Remembered name".into(), note: "Remembered note".into(),
    });
    let view = ViewSettings {
        theme: Some(Theme::Dark),
        columns: Some(ColumnSizes { sidebar: 250, details: 400, details_height: 300 }),
    };
    let mut disk = settings_with_groups(&[(DESKTOP, "Desktop")]);
    disk.entries.insert("disk-only".into(), Entry { note: "Never loaded".into(), ..Default::default() });
    for existing in [vec![0xff, 0x00, b'{'], serde_json::to_vec(&disk).unwrap()] {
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
    assert_eq!(load_preferences(dir.path()).unwrap_err().code, ErrorCode::PreferencesInvalid);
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
    assert_eq!(error.code, ErrorCode::PreferencesWrite);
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
    assert_eq!(load_preferences(dir.path()).unwrap_err().code, ErrorCode::PreferencesRead);
    assert_eq!(update_sandbox_entry(dir.path(), "my-project", json!({"favorite": true})).unwrap_err().code, ErrorCode::PreferencesRead);
    assert_eq!(create_group(dir.path(), "Web", None).unwrap_err().code, ErrorCode::PreferencesRead);
    assert_eq!(delete_group(dir.path(), WEB).unwrap_err().code, ErrorCode::PreferencesRead);
    assert_eq!(save_view(dir.path(), ViewChanges::default()).unwrap_err().code, ErrorCode::PreferencesRead);
    assert!(file.is_dir());
    std::fs::remove_dir(&file).unwrap();
    let settings = settings_with_groups(&[(WEB, "Web")]);
    std::fs::write(&file, serde_json::to_vec(&settings).unwrap()).unwrap();
    assert!(load_preferences(dir.path()).unwrap().settings.groups.contains(WEB));
}

#[test]
fn same_group_names_in_different_branches_roundtrip_with_distinct_assignments() {
    let dir = tempfile::tempdir().unwrap();
    let mut settings = settings_with_groups(&[
        (WEB, "Web"), (DESKTOP, "Desktop"), (WEB_BACKEND, "Backend"), (DESKTOP_BACKEND, "Backend"),
    ]);
    settings.group_parents.insert(WEB_BACKEND.into(), WEB.into());
    settings.group_parents.insert(DESKTOP_BACKEND.into(), DESKTOP.into());
    settings.entries.insert("project-a".into(), Entry {
        group: WEB_BACKEND.into(), favorite: true, note: "Keep the note".into(), ..Default::default()
    });
    settings.entries.insert("project-b".into(), Entry {
        group: DESKTOP_BACKEND.into(), label: "Keep the label".into(), ..Default::default()
    });
    recreate_preferences(dir.path(), settings.clone(), ViewSettings::default()).unwrap();
    save_view(dir.path(), ViewChanges { theme: Some(Theme::Dark), columns: None }).unwrap();
    let loaded = load_preferences(dir.path()).unwrap();
    assert_eq!(serde_json::to_value(loaded.settings).unwrap(), serde_json::to_value(settings).unwrap());
    assert_eq!(loaded.view.theme, Some(Theme::Dark));
}

#[test]
fn group_names_must_be_nonempty_and_unique_within_their_parent() {
    let mut settings = settings_with_groups(&[
        (WEB, "Web"), (DESKTOP, "Desktop"), (WEB_BACKEND, "Backend"), (DESKTOP_BACKEND, "Backend"),
    ]);
    assert!(validate_settings(&settings).is_err());
    settings.group_parents.insert(WEB_BACKEND.into(), WEB.into());
    settings.group_parents.insert(DESKTOP_BACKEND.into(), WEB.into());
    assert!(validate_settings(&settings).is_err());
    settings.group_parents.insert(DESKTOP_BACKEND.into(), DESKTOP.into());
    validate_settings(&settings).unwrap();
    settings.group_names.insert(WEB_BACKEND.into(), "Web".into());
    validate_settings(&settings).unwrap();
    settings.group_names.insert(DESKTOP_BACKEND.into(), " ".into());
    assert!(validate_settings(&settings).is_err());
}

#[test]
fn legacy_and_incomplete_groups_are_rejected_without_overwriting_the_file() {
    let dir = tempfile::tempdir().unwrap();
    let file = dir.path().join("settings.json");
    let mut mixed = settings_with_groups(&[(WEB, "Web")]);
    mixed.groups.insert("Work".into());
    let mut missing_name = settings_with_groups(&[(WEB, "Web")]);
    missing_name.group_names.clear();
    let mut orphan = settings_with_groups(&[(WEB, "Web")]);
    orphan.groups.clear();
    orphan.entries.insert("my-project".into(), Entry { group: WEB.into(), ..Default::default() });

    for original in [
        br#"{"groups":["Work"]}"#.to_vec(),
        serde_json::to_vec(&mixed).unwrap(),
        serde_json::to_vec(&missing_name).unwrap(),
        serde_json::to_vec(&orphan).unwrap(),
        serde_json::to_vec(&settings_with_groups(&[("Work", "Work")])).unwrap(),
    ] {
        std::fs::write(&file, &original).unwrap();
        assert_eq!(load_preferences(dir.path()).unwrap_err().code, ErrorCode::PreferencesInvalid);
        assert_eq!(save_view(dir.path(), ViewChanges::default()).unwrap_err().code, ErrorCode::PreferencesInvalid);
        assert_eq!(create_group(dir.path(), "Web", None).unwrap_err().code, ErrorCode::PreferencesInvalid);
        assert_eq!(std::fs::read(&file).unwrap(), original);
    }
}
