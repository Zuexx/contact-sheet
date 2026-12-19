use std::path::{Path, PathBuf};
use std::process::Command;

use tempfile::TempDir;

use crate::publish::{self, Remote};

const A: &str = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
const B: &str = "9f8e7d6c-5b4a-4c3d-9e2f-1a0b9c8d7e6f";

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
fn commits_only_the_content_paths() {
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

#[cfg(unix)]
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
    run(repo, &["push", "-q", "origin", "main"]);
    run(repo, &["fetch", "-q", "origin"]);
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

#[test]
fn code_commits_on_local_main_block_publishing_instead_of_being_pushed() {
    let f = fixture();
    write(&f.repo, "src/app.ts", "code\n");
    run(&f.repo, &["add", "src/app.ts"]);
    run(&f.repo, &["commit", "-q", "-m", "local code change"]);
    let state = publish::state(&f.repo).expect("state");
    assert_eq!(state.blocked, vec!["local code change".to_string()]);
    assert_eq!(state.unpushed, Vec::<String>::new());

    add_photo_b(&f.repo);
    let head = run(&f.repo, &["rev-parse", "HEAD"]);
    let err = publish::commit(&f.repo, "新增 1 張照片").expect_err("blocked");
    assert!(err.contains("local code change"), "{err}");
    assert_eq!(run(&f.repo, &["rev-parse", "HEAD"]), head);
    assert_eq!(run(&f.repo, &["diff", "--cached", "--name-only"]), "");
    assert!(publish::push(&f.repo).is_err());
    assert!(!try_run(&f.origin, &["rev-parse", "--verify", "-q", "content"]));
}

#[test]
fn a_local_merge_of_a_code_branch_blocks_publishing() {
    let f = fixture();
    run(&f.repo, &["switch", "-q", "-c", "feature"]);
    write(&f.repo, "src/app.ts", "code\n");
    run(&f.repo, &["add", "src/app.ts"]);
    run(&f.repo, &["commit", "-q", "-m", "feature work"]);
    run(&f.repo, &["switch", "-q", "main"]);
    write(&f.repo, "site/src/content/posts/new.md", "new\n");
    run(&f.repo, &["add", "-A"]);
    run(&f.repo, &["commit", "-q", "-m", "content first"]);
    run(&f.repo, &["merge", "-q", "--no-ff", "-m", "Merge feature", "feature"]);
    let state = publish::state(&f.repo).expect("state");
    assert!(state.blocked.contains(&"Merge feature".to_string()), "{:?}", state.blocked);
    assert!(state.blocked.contains(&"feature work".to_string()), "{:?}", state.blocked);
    assert!(publish::push(&f.repo).is_err());
}

#[test]
fn content_only_local_commits_are_unpushed_not_blocked() {
    let f = fixture();
    add_photo_b(&f.repo);
    run(&f.repo, &["add", "-A"]);
    run(&f.repo, &["commit", "-q", "-m", "by hand"]);
    let state = publish::state(&f.repo).expect("state");
    assert_eq!(state.unpushed, vec!["by hand".to_string()]);
    assert_eq!(state.blocked, Vec::<String>::new());
}

#[test]
fn refuses_during_a_merge_and_leaves_the_index_alone() {
    let f = fixture();
    run(&f.repo, &["switch", "-q", "-c", "side"]);
    write(&f.repo, "README.md", "side\n");
    run(&f.repo, &["commit", "-q", "-am", "side"]);
    run(&f.repo, &["switch", "-q", "main"]);
    write(&f.repo, "README.md", "main\n");
    run(&f.repo, &["commit", "-q", "-am", "main"]);
    assert!(!try_run(&f.repo, &["merge", "-q", "side"]));
    add_photo_b(&f.repo);
    let err = publish::commit(&f.repo, "新增 1 張照片").expect_err("merging");
    assert!(err.contains("merge"), "{err}");
    let staged = run(&f.repo, &["diff", "--cached", "--name-only"]);
    assert!(!staged.contains(B), "{staged}");
}

#[cfg(unix)]
#[test]
fn a_failed_commit_restores_the_index_and_says_what_failed() {
    let f = fixture();
    write(&f.repo, "README.md", "staged by hand\n");
    run(&f.repo, &["add", "README.md"]);
    write(&f.repo, "hooks/pre-commit", "#!/bin/sh\nexit 1\n");
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(f.repo.join("hooks/pre-commit"), std::fs::Permissions::from_mode(0o755)).expect("chmod");
    }
    run(&f.repo, &["config", "core.hooksPath", "hooks"]);
    add_photo_b(&f.repo);
    let head = run(&f.repo, &["rev-parse", "HEAD"]);
    let err = publish::commit(&f.repo, "新增 1 張照片").expect_err("hook fails");
    assert!(err.contains("commit"), "{err:?}");
    assert_eq!(run(&f.repo, &["rev-parse", "HEAD"]), head);
    assert_eq!(run(&f.repo, &["diff", "--cached", "--name-only"]), "README.md");
}

fn clone_of(f: &Fixture, name: &str) -> PathBuf {
    let dir = f.repo.parent().expect("parent").join(name);
    run(f.repo.parent().expect("parent"), &["clone", "-q", f.origin.to_str().expect("utf8"), dir.to_str().expect("utf8")]);
    identity(&dir);
    dir
}

fn merge_content_on_github(f: &Fixture) {
    let github = clone_of(f, "github");
    run(&github, &["fetch", "-q", "origin", "content"]);
    run(&github, &["merge", "-q", "--no-ff", "-m", "Merge content", "origin/content"]);
    run(&github, &["push", "-q", "origin", "main"]);
}

#[test]
fn an_unmerged_publish_from_another_computer_gets_a_plain_error() {
    let f = fixture();
    let other = clone_of(&f, "other");
    write(&other, "site/src/content/posts/other.md", "other\n");
    publish::commit(&other, "新增 1 篇文章").expect("other commit");
    publish::push(&other).expect("other push");
    let theirs = run(&f.origin, &["rev-parse", "content"]);

    add_photo_b(&f.repo);
    publish::commit(&f.repo, "新增 1 張照片").expect("commit");
    let err = publish::push(&f.repo).expect_err("rejected");
    assert!(err.contains("另一台") || err.contains("another"), "{err}");
    assert!(!err.contains("git pull"), "{err}");
    assert_eq!(run(&f.origin, &["rev-parse", "content"]), theirs);
}

#[test]
fn a_merged_content_branch_that_was_rewritten_upstream_is_safely_replaced() {
    let f = fixture();
    let other = clone_of(&f, "other");
    write(&other, "site/src/content/posts/other.md", "other\n");
    publish::commit(&other, "新增 1 篇文章").expect("other commit");
    publish::push(&other).expect("other push");
    merge_content_on_github(&f);

    add_photo_b(&f.repo);
    publish::commit(&f.repo, "新增 1 張照片").expect("commit");
    let sha = run(&f.repo, &["rev-parse", "HEAD"]);
    publish::push(&f.repo).expect("merged content can be replaced");
    assert_eq!(run(&f.origin, &["rev-parse", "content"]), sha);
}

#[test]
fn a_series_list_change_alone_is_published() {
    let f = fixture();
    write(&f.repo, "site/src/data/series.json", "[]\n");
    write(&f.repo, "HANDOFF.md", "notes\n");
    let before = publish::state(&f.repo).expect("state");
    assert_eq!(before.outside, vec!["HANDOFF.md".to_string()]);
    publish::commit(&f.repo, "更新主題").expect("commit");
    assert_eq!(files_in_head(&f.repo), vec!["site/src/data/series.json".to_string()]);
    let after = publish::state(&f.repo).expect("state");
    assert_eq!(after.changes, vec![]);
    assert_eq!(after.outside, vec!["HANDOFF.md".to_string()]);
}
