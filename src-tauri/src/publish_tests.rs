use std::path::Path;
use std::process::Command;

use tempfile::TempDir;

use crate::publish::{CONTENT_PATHS, Change, ChangeKind, is_content, pending, unpublished_ids};

const A: &str = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
const B: &str = "9f8e7d6c-5b4a-4c3d-9e2f-1a0b9c8d7e6f";

fn git(dir: &Path, args: &[&str]) {
    let out = Command::new("git")
        .args(["-c", "user.name=test", "-c", "user.email=test@example.invalid", "-c", "commit.gpgsign=false"])
        .args(args)
        .current_dir(dir)
        .output()
        .expect("run git");
    assert!(out.status.success(), "git {args:?}: {}", String::from_utf8_lossy(&out.stderr));
}

fn write(dir: &Path, rel: &str, body: &str) {
    let path = dir.join(rel);
    std::fs::create_dir_all(path.parent().expect("parent")).expect("mkdir");
    std::fs::write(path, body).expect("write");
}

fn repo_with_photo_a() -> TempDir {
    let dir = tempfile::tempdir().expect("tempdir");
    git(dir.path(), &["init", "-q", "-b", "main"]);
    write(dir.path(), &format!("site/src/data/photos/{A}.json"), "{}\n");
    write(dir.path(), &format!("site/public/photos/{A}/640.webp"), "a");
    write(dir.path(), "site/src/content/posts/old.md", "old\n");
    write(dir.path(), "README.md", "readme\n");
    git(dir.path(), &["add", "-A"]);
    git(dir.path(), &["commit", "-q", "-m", "init"]);
    dir
}

fn change(path: &str, kind: ChangeKind) -> Change {
    Change { path: path.to_string(), kind }
}

#[test]
fn content_paths_match_the_ci_file() {
    let file = Path::new(env!("CARGO_MANIFEST_DIR")).join("../.github/content-paths");
    let text = std::fs::read_to_string(file).expect("read .github/content-paths");
    let listed: Vec<&str> = text.lines().map(str::trim).filter(|l| !l.is_empty()).collect();
    assert_eq!(listed, CONTENT_PATHS);
}

#[test]
fn clean_repo_has_nothing_pending() {
    let dir = repo_with_photo_a();
    assert_eq!(pending(dir.path()).expect("pending"), vec![]);
}

#[test]
fn lists_added_modified_and_deleted_content_only() {
    let dir = repo_with_photo_a();
    write(dir.path(), &format!("site/src/data/photos/{B}.json"), "{}\n");
    write(dir.path(), &format!("site/public/photos/{B}/640.webp"), "b");
    write(dir.path(), &format!("site/public/photos/{B}/1280.webp"), "b");
    write(dir.path(), &format!("site/src/data/photos/{A}.json"), "{\"title\":\"x\"}\n");
    std::fs::remove_file(dir.path().join("site/src/content/posts/old.md")).expect("rm");
    write(dir.path(), "site/src/content/posts/東京.md", "新文章\n");
    write(dir.path(), "README.md", "changed\n");
    write(dir.path(), "notes.txt", "stray\n");

    let got = pending(dir.path()).expect("pending");
    assert_eq!(
        got,
        vec![
            change(&format!("site/public/photos/{B}/1280.webp"), ChangeKind::Added),
            change(&format!("site/public/photos/{B}/640.webp"), ChangeKind::Added),
            change("site/src/content/posts/old.md", ChangeKind::Deleted),
            change("site/src/content/posts/東京.md", ChangeKind::Added),
            change(&format!("site/src/data/photos/{A}.json"), ChangeKind::Modified),
            change(&format!("site/src/data/photos/{B}.json"), ChangeKind::Added),
        ]
    );
}

#[test]
fn staged_changes_count_too() {
    let dir = repo_with_photo_a();
    write(dir.path(), &format!("site/src/data/photos/{B}.json"), "{}\n");
    git(dir.path(), &["add", "site/src/data/photos"]);
    git(dir.path(), &["rm", "-q", "-r", &format!("site/public/photos/{A}")]);
    let got = pending(dir.path()).expect("pending");
    assert_eq!(
        got,
        vec![
            change(&format!("site/public/photos/{A}/640.webp"), ChangeKind::Deleted),
            change(&format!("site/src/data/photos/{B}.json"), ChangeKind::Added),
        ]
    );
}

#[test]
fn leftovers_ignored_by_git_are_not_pending() {
    let dir = repo_with_photo_a();
    write(dir.path(), ".gitignore", "site/public/photos/.tmp-*/\nsite/src/data/photos/.tmp-*.json\n");
    git(dir.path(), &["add", ".gitignore"]);
    git(dir.path(), &["commit", "-q", "-m", "ignore"]);
    write(dir.path(), &format!("site/public/photos/.tmp-{B}/640.webp"), "b");
    write(dir.path(), &format!("site/src/data/photos/.tmp-{B}.json"), "{}");
    assert_eq!(pending(dir.path()).expect("pending"), vec![]);
}

#[test]
fn not_a_repo_is_an_error() {
    let dir = tempfile::tempdir().expect("tempdir");
    assert!(pending(dir.path()).is_err());
}

#[test]
fn unpublished_ids_come_from_json_and_image_changes() {
    let changes = vec![
        change(&format!("site/src/data/photos/{B}.json"), ChangeKind::Added),
        change(&format!("site/public/photos/{B}/640.webp"), ChangeKind::Added),
        change(&format!("site/public/photos/{A}/640.webp"), ChangeKind::Modified),
        change("site/src/data/photos/5d6e7f80-91a2-4b3c-8d4e-5f60718293a4.json", ChangeKind::Deleted),
        change("site/src/content/posts/a.md", ChangeKind::Modified),
        change("site/src/data/photos/.gitkeep", ChangeKind::Added),
    ];
    assert_eq!(unpublished_ids(&changes), vec![A.to_string(), B.to_string()]);
}

#[test]
fn staged_then_deleted_file_is_not_pending() {
    let dir = repo_with_photo_a();
    write(dir.path(), &format!("site/src/data/photos/{B}.json"), "{}\n");
    git(dir.path(), &["add", "site/src/data/photos"]);
    std::fs::remove_file(dir.path().join(format!("site/src/data/photos/{B}.json"))).expect("rm");
    assert_eq!(pending(dir.path()).expect("pending"), vec![]);
}

#[test]
fn content_only_pull_requests_skip_the_test_workflow() {
    let workflow = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../.github/workflows/test.yml")).expect("read test.yml");
    let ignored: Vec<&str> = workflow
        .lines()
        .skip_while(|l| l.trim() != "paths-ignore:")
        .skip(1)
        .map_while(|l| l.trim().strip_prefix("- "))
        .collect();
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("..");
    let expected: Vec<String> =
        CONTENT_PATHS.iter().map(|p| if root.join(p).is_file() { (*p).to_string() } else { format!("{p}/**") }).collect();
    let mut ignored_sorted = ignored.clone();
    ignored_sorted.sort_unstable();
    let mut expected_sorted = expected.clone();
    expected_sorted.sort_unstable();
    assert_eq!(ignored_sorted, expected_sorted, "test.yml pull_request paths-ignore must list exactly publish::CONTENT_PATHS");
}

#[test]
fn the_series_list_is_content_but_its_lookalikes_are_not() {
    assert!(is_content("site/src/data/series.json"));
    assert!(is_content("site/src/data/photos/x.json"));
    for path in ["site/src/data/series.json.bak", "site/src/data/series.jsonx", "site/src/data/cameras.json"] {
        assert!(!is_content(path), "{path}");
    }
}

#[test]
fn a_changed_series_list_is_pending() {
    let dir = repo_with_photo_a();
    write(dir.path(), "site/src/data/series.json", "[]\n");
    assert_eq!(pending(dir.path()).expect("pending"), vec![change("site/src/data/series.json", ChangeKind::Added)]);
}
