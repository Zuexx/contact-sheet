use std::path::{Path, PathBuf};
use std::process::Command;

use tempfile::TempDir;

use crate::publish::{self, Remote};

const A: &str = "20240501-093000-a";
const B: &str = "20240502-100000-b";

fn run(dir: &Path, args: &[&str]) -> String {
    let out = Command::new("git").args(args).current_dir(dir).output().expect("run git");
    assert!(out.status.success(), "git {args:?}: {}", String::from_utf8_lossy(&out.stderr));
    String::from_utf8_lossy(&out.stdout).trim().to_string()
}

fn try_run(dir: &Path, args: &[&str]) -> bool {
    Command::new("git").args(args).current_dir(dir).output().expect("run git").status.success()
}

fn write(dir: &Path, rel: &str, body: &str) {
    let path = dir.join(rel);
    std::fs::create_dir_all(path.parent().expect("parent")).expect("mkdir");
    std::fs::write(path, body).expect("write");
}

struct Fixture {
    _tmp: TempDir,
    repo: PathBuf,
    origin: PathBuf,
}

fn identity(dir: &Path) {
    run(dir, &["config", "user.name", "test"]);
    run(dir, &["config", "user.email", "test@example.invalid"]);
    run(dir, &["config", "commit.gpgsign", "false"]);
}

fn fixture() -> Fixture {
    let tmp = tempfile::tempdir().expect("tempdir");
    let origin = tmp.path().join("origin.git");
    let repo = tmp.path().join("repo");
    std::fs::create_dir_all(&repo).expect("mkdir");
    run(tmp.path(), &["init", "-q", "--bare", "-b", "main", origin.to_str().expect("utf8")]);
    run(&repo, &["init", "-q", "-b", "main"]);
    identity(&repo);
    write(&repo, &format!("site/src/data/photos/{A}.json"), "{}\n");
    write(&repo, &format!("site/public/photos/{A}/640.webp"), "a");
    write(&repo, "site/src/content/posts/old.md", "old\n");
    write(&repo, "README.md", "readme\n");
    run(&repo, &["add", "-A"]);
    run(&repo, &["commit", "-q", "-m", "init"]);
    run(&repo, &["remote", "add", "origin", origin.to_str().expect("utf8")]);
    run(&repo, &["push", "-q", "origin", "main"]);
    run(&repo, &["fetch", "-q", "origin"]);
    Fixture { _tmp: tmp, repo, origin }
}

fn add_photo_b(repo: &Path) {
    write(repo, &format!("site/src/data/photos/{B}.json"), "{}\n");
    write(repo, &format!("site/public/photos/{B}/640.webp"), "b");
}

fn files_in_head(repo: &Path) -> Vec<String> {
    let out = run(repo, &["show", "--name-only", "--format=", "HEAD"]);
    out.lines().map(str::to_string).collect()
}

#[test]
fn commits_only_the_three_content_folders() {
    let f = fixture();
    add_photo_b(&f.repo);
    write(&f.repo, "site/src/content/posts/new.md", "new\n");
    write(&f.repo, "README.md", "changed\n");
    write(&f.repo, "notes.txt", "draft\n");
    publish::commit(&f.repo, "新增 1 張照片").expect("commit");
    assert_eq!(
        files_in_head(&f.repo),
        vec![
            format!("site/public/photos/{B}/640.webp"),
            "site/src/content/posts/new.md".to_string(),
            format!("site/src/data/photos/{B}.json"),
        ]
    );
    assert_eq!(run(&f.repo, &["log", "-1", "--format=%s"]), "新增 1 張照片");
    let state = publish::state(&f.repo).expect("state");
    assert_eq!(state.changes, vec![]);
    assert_eq!(state.outside, vec!["README.md".to_string(), "notes.txt".to_string()]);
}

#[test]
fn files_staged_before_are_not_committed_and_stay_staged() {
    let f = fixture();
    write(&f.repo, "README.md", "staged by hand\n");
    run(&f.repo, &["add", "README.md"]);
    add_photo_b(&f.repo);
    publish::commit(&f.repo, "新增 1 張照片").expect("commit");
    assert!(!files_in_head(&f.repo).contains(&"README.md".to_string()));
    assert_eq!(run(&f.repo, &["diff", "--cached", "--name-only"]), "README.md");
}

#[test]
fn removed_photos_are_committed_as_deletions() {
    let f = fixture();
    std::fs::remove_file(f.repo.join(format!("site/src/data/photos/{A}.json"))).expect("rm json");
    std::fs::remove_dir_all(f.repo.join(format!("site/public/photos/{A}"))).expect("rm dir");
    publish::commit(&f.repo, "移除 1 張照片").expect("commit");
    assert_eq!(run(&f.repo, &["ls-files", "site/src/data/photos", "site/public/photos"]), "");
}

#[test]
fn nothing_to_publish_is_an_error() {
    let f = fixture();
    write(&f.repo, "README.md", "changed\n");
    let head = run(&f.repo, &["rev-parse", "HEAD"]);
    assert!(publish::commit(&f.repo, "x").is_err());
    assert_eq!(run(&f.repo, &["rev-parse", "HEAD"]), head);
}

#[test]
fn refuses_when_not_on_main() {
    let f = fixture();
    run(&f.repo, &["switch", "-q", "-c", "feature"]);
    add_photo_b(&f.repo);
    let err = publish::commit(&f.repo, "x").expect_err("not main");
    assert!(err.contains("feature"), "{err}");
    assert_eq!(publish::state(&f.repo).expect("state").branch, "feature");
    assert!(publish::push(&f.repo).is_err());
}

#[test]
fn push_goes_to_content_not_main() {
    let f = fixture();
    let main_before = run(&f.origin, &["rev-parse", "main"]);
    add_photo_b(&f.repo);
    let sha = publish::commit(&f.repo, "新增 1 張照片").expect("commit");
    publish::push(&f.repo).expect("push");
    assert_eq!(run(&f.origin, &["rev-parse", "content"]), sha);
    assert_eq!(run(&f.origin, &["rev-parse", "main"]), main_before);
    let state = publish::state(&f.repo).expect("state");
    assert_eq!(state.unpushed, Vec::<String>::new());
    assert_eq!(state.remote, Remote::Pushed { sha });
}

#[test]
fn failed_push_keeps_the_commit_and_retry_works() {
    let f = fixture();
    let missing = f.repo.parent().expect("parent").join("nowhere.git");
    run(&f.repo, &["remote", "set-url", "origin", missing.to_str().expect("utf8")]);
    add_photo_b(&f.repo);
    let sha = publish::commit(&f.repo, "新增 1 張照片").expect("commit");
    let err = publish::push(&f.repo).expect_err("push fails");
    assert!(!err.is_empty());
    assert_eq!(run(&f.repo, &["rev-parse", "HEAD"]), sha);
    let state = publish::state(&f.repo).expect("state");
    assert_eq!(state.unpushed, vec!["新增 1 張照片".to_string()]);
    assert_eq!(state.remote, Remote::NotPushed);

    run(&f.repo, &["remote", "set-url", "origin", f.origin.to_str().expect("utf8")]);
    publish::push(&f.repo).expect("retry");
    assert_eq!(run(&f.origin, &["rev-parse", "content"]), sha);
    assert_eq!(publish::state(&f.repo).expect("state").unpushed, Vec::<String>::new());
}

#[test]
fn sync_main_fast_forwards_after_the_content_pr_is_merged() {
    let f = fixture();
    add_photo_b(&f.repo);
    let sha = publish::commit(&f.repo, "新增 1 張照片").expect("commit");
    publish::push(&f.repo).expect("push");

    let github = f.repo.parent().expect("parent").join("github");
    run(f.repo.parent().expect("parent"), &["clone", "-q", f.origin.to_str().expect("utf8"), github.to_str().expect("utf8")]);
    identity(&github);
    run(&github, &["fetch", "-q", "origin", "content"]);
    run(&github, &["merge", "-q", "--no-ff", "-m", "Merge content", "origin/content"]);
    run(&github, &["push", "-q", "origin", "main"]);
    let merge = run(&github, &["rev-parse", "HEAD"]);

    publish::sync_main(&f.repo).expect("sync");
    assert_eq!(run(&f.repo, &["rev-parse", "HEAD"]), merge);
    assert_eq!(publish::state(&f.repo).expect("state").remote, Remote::Merged { sha: merge.clone() });
    assert!(try_run(&f.repo, &["merge-base", "--is-ancestor", &sha, "HEAD"]));
}

#[test]
fn sync_main_refuses_to_lose_local_commits() {
    let f = fixture();
    let other = f.repo.parent().expect("parent").join("other");
    run(f.repo.parent().expect("parent"), &["clone", "-q", f.origin.to_str().expect("utf8"), other.to_str().expect("utf8")]);
    identity(&other);
    write(&other, "README.md", "elsewhere\n");
    run(&other, &["commit", "-q", "-am", "elsewhere"]);
    run(&other, &["push", "-q", "origin", "main"]);

    add_photo_b(&f.repo);
    let sha = publish::commit(&f.repo, "新增 1 張照片").expect("commit");
    assert!(publish::sync_main(&f.repo).is_err());
    assert_eq!(run(&f.repo, &["rev-parse", "HEAD"]), sha);
}

fn install_hooks(repo: &Path) -> PathBuf {
    let project = Path::new(env!("CARGO_MANIFEST_DIR")).join("..");
    let real = std::fs::read_to_string(project.join(".githooks/pre-commit")).expect("read hook");
    let fake_bin = repo.parent().expect("parent").join("fake-bin");
    std::fs::create_dir_all(&fake_bin).expect("mkdir");
    let marker = repo.parent().expect("parent").join("pnpm-ran");
    write(&fake_bin, "pnpm", &format!("#!/bin/sh\ntouch '{}'\nexit 1\n", marker.display()));
    let (shebang, rest) = real.split_once('\n').expect("shebang");
    write(repo, ".githooks/pre-commit", &format!("{shebang}\nPATH='{}':\"$PATH\"\n{rest}", fake_bin.display()));
    write(repo, ".github/content-paths", &std::fs::read_to_string(project.join(".github/content-paths")).expect("paths"));
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        for f in [fake_bin.join("pnpm"), repo.join(".githooks/pre-commit")] {
            std::fs::set_permissions(f, std::fs::Permissions::from_mode(0o755)).expect("chmod");
        }
    }
    run(repo, &["add", ".githooks", ".github"]);
    run(repo, &["commit", "-q", "--no-verify", "-m", "hooks"]);
    run(repo, &["config", "core.hooksPath", ".githooks"]);
    marker
}

#[cfg(unix)]
#[test]
fn pre_commit_hook_skips_pnpm_for_content_only_commits() {
    let f = fixture();
    let marker = install_hooks(&f.repo);

    write(&f.repo, "README.md", "code change\n");
    run(&f.repo, &["add", "README.md"]);
    assert!(!try_run(&f.repo, &["commit", "-q", "-m", "code"]), "code commits must go through pnpm check");
    assert!(marker.exists(), "the fake pnpm should have run for a code commit");
    std::fs::remove_file(&marker).expect("rm marker");

    add_photo_b(&f.repo);
    publish::commit(&f.repo, "新增 1 張照片").expect("content commit passes the hook");
    assert!(!marker.exists(), "pnpm must not run for content-only commits");
}

#[test]
fn an_empty_posts_folder_does_not_break_the_commit() {
    let f = fixture();
    run(&f.repo, &["rm", "-q", "-r", "site/src/content/posts"]);
    run(&f.repo, &["commit", "-q", "-m", "no posts yet"]);
    std::fs::create_dir_all(f.repo.join("site/src/content/posts")).expect("mkdir");
    add_photo_b(&f.repo);
    publish::commit(&f.repo, "新增 1 張照片").expect("commit with an empty posts folder");
    assert_eq!(files_in_head(&f.repo).len(), 2);
}
