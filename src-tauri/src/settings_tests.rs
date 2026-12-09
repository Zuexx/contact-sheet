use std::path::Path;
use std::process::Command;

use crate::settings::{Settings, load, save, validate_repo};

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
    let settings = Settings { repo: Some("/Users/me/contact-sheet".to_string()) };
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
