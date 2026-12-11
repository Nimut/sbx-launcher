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
    save_settings(tmp.path(), &settings).unwrap(); save_settings(tmp.path(), &settings).unwrap();
    let loaded = load_settings(tmp.path()).unwrap(); assert!(loaded.entry("my-project").favorite);
    assert_eq!(loaded.entry("my-project").note, "Lokale Notiz");
    assert_eq!(loaded.entry("my-project").group, "Work");
}
