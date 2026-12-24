use std::path::Path;
use std::process::Command;

use crate::settings::{AppSettings, Settings, load, save, set_stats_key, validate_repo, with_repo};

fn git_init(dir: &Path) {
    let ok = Command::new("git").args(["init", "-q"]).current_dir(dir).status().expect("git init").success();
    assert!(ok);
}

fn photos_dir(dir: &Path) {
    std::fs::create_dir_all(dir.join("site/src/data/photos")).expect("mkdir");
}

#[test]
fn missing_settings_file_means_defaults() {
    let dir = tempfile::tempdir().expect("tempdir");
    assert_eq!(load(&dir.path().join("nested")), Settings::default());
}

#[test]
fn saved_settings_load_back() {
    let dir = tempfile::tempdir().expect("tempdir");
    let config = dir.path().join("nested/config");
    let settings = Settings { repo: Some("/Users/me/contact-sheet".to_string()), stats_key: Some("k".repeat(43)) };
    save(&config, &settings).expect("save");
    assert_eq!(load(&config), settings);
}

#[test]
fn broken_settings_file_means_defaults() {
    let dir = tempfile::tempdir().expect("tempdir");
    std::fs::write(dir.path().join("settings.json"), "{ nope").expect("write");
    assert_eq!(load(dir.path()), Settings::default());
}

#[test]
fn repo_with_photos_folder_is_accepted() {
    let dir = tempfile::tempdir().expect("tempdir");
    git_init(dir.path());
    photos_dir(dir.path());
    let paths = validate_repo(dir.path()).expect("valid");
    assert_eq!(paths.root(), dir.path());
}

#[test]
fn folder_that_is_not_a_git_repo_is_rejected() {
    let dir = tempfile::tempdir().expect("tempdir");
    photos_dir(dir.path());
    assert!(validate_repo(dir.path()).is_err());
}

#[test]
fn repo_without_photos_folder_is_rejected() {
    let dir = tempfile::tempdir().expect("tempdir");
    git_init(dir.path());
    std::fs::create_dir_all(dir.path().join("site/src/data")).expect("mkdir");
    assert!(validate_repo(dir.path()).is_err());
}

#[test]
fn subfolder_of_another_repo_is_rejected() {
    let dir = tempfile::tempdir().expect("tempdir");
    git_init(dir.path());
    let inner = dir.path().join("inner");
    photos_dir(&inner);
    assert!(validate_repo(&inner).is_err());
}

#[test]
fn missing_folder_is_rejected() {
    let dir = tempfile::tempdir().expect("tempdir");
    assert!(validate_repo(&dir.path().join("gone")).is_err());
}

#[test]
fn changing_the_repo_keeps_the_stats_key() {
    let dir = tempfile::tempdir().expect("tempdir");
    save(dir.path(), &Settings { repo: Some("/old".to_string()), stats_key: Some("k".repeat(43)) }).expect("save");
    let saved = with_repo(dir.path(), "/new".to_string()).expect("with_repo");
    assert_eq!(saved, Settings { repo: Some("/new".to_string()), stats_key: Some("k".repeat(43)) });
    assert_eq!(load(dir.path()), saved);
}

#[test]
fn settings_from_before_the_stats_key_still_load() {
    let dir = tempfile::tempdir().expect("tempdir");
    std::fs::write(dir.path().join("settings.json"), r#"{ "repo": "/Users/me/contact-sheet" }"#).expect("write");
    assert_eq!(load(dir.path()), Settings { repo: Some("/Users/me/contact-sheet".to_string()), stats_key: None });
}

#[test]
fn no_stats_key_means_no_stats_key_field_on_disk() {
    let dir = tempfile::tempdir().expect("tempdir");
    save(dir.path(), &Settings { repo: Some("/r".to_string()), stats_key: None }).expect("save");
    let text = std::fs::read_to_string(dir.path().join("settings.json")).expect("read");
    assert!(!text.contains("stats_key"), "{text}");
}

#[test]
fn what_the_frontend_sees_never_holds_the_key() {
    let key = "secret-".repeat(7);
    let shown = AppSettings::from(&Settings { repo: Some("/r".to_string()), stats_key: Some(key.clone()) });
    assert_eq!(shown, AppSettings { repo: Some("/r".to_string()), has_stats_key: true });
    let json = serde_json::to_string(&shown).expect("json");
    assert!(!json.contains(&key), "{json}");
    assert!(!AppSettings::from(&Settings::default()).has_stats_key);
}

#[test]
fn stats_key_is_trimmed_removed_when_empty_and_refused_when_short() {
    let dir = tempfile::tempdir().expect("tempdir");
    save(dir.path(), &Settings { repo: Some("/r".to_string()), stats_key: None }).expect("save");
    let key = "k".repeat(32);
    assert_eq!(set_stats_key(dir.path(), &format!("  {key}\n")).expect("set").stats_key, Some(key.clone()));
    assert!(set_stats_key(dir.path(), &"k".repeat(31)).is_err());
    assert_eq!(load(dir.path()).stats_key, Some(key));
    assert_eq!(set_stats_key(dir.path(), "   ").expect("clear").stats_key, None);
    assert_eq!(load(dir.path()), Settings { repo: Some("/r".to_string()), stats_key: None });
}
