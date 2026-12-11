use std::io;
use std::path::{Path, PathBuf};
use std::process::Command;

use tempfile::TempDir;

use crate::photo::store::{RemoveError, RepoPaths, clean_leftovers, remove_photo};
use crate::posts::{self, PostError, PostSlug, SaveStep, version_of};

const PHOTO: &str = "3f2b8c1e-9a4d-4e7f-8b21-6c0d5e9a1f47";

struct Repo {
    _dir: TempDir,
    paths: RepoPaths,
}

fn repo() -> Repo {
    let dir = tempfile::tempdir().expect("tempdir");
    for sub in ["site/src/data/photos", "site/public/photos", "site/src/content/posts"] {
        std::fs::create_dir_all(dir.path().join(sub)).expect("mkdir");
    }
    let paths = RepoPaths::new(dir.path().to_path_buf());
    Repo { _dir: dir, paths }
}

fn post_path(r: &Repo, name: &str) -> PathBuf {
    r.paths.posts_dir().join(name)
}

fn write_post(r: &Repo, name: &str, text: &str) {
    let path = post_path(r, name);
    std::fs::create_dir_all(path.parent().expect("parent")).expect("mkdir");
    std::fs::write(path, text).expect("write");
}

fn read_post(r: &Repo, name: &str) -> String {
    std::fs::read_to_string(post_path(r, name)).expect("read")
}

fn entries(dir: &Path) -> Vec<String> {
    let mut names: Vec<String> =
        std::fs::read_dir(dir).expect("read dir").map(|e| e.expect("entry").file_name().to_string_lossy().into_owned()).collect();
    names.sort();
    names
}

fn listed(r: &Repo) -> Vec<(String, String, bool)> {
    posts::list(&r.paths).expect("list").posts.into_iter().map(|p| (p.name, p.text, p.published)).collect()
}

fn version(r: &Repo, name: &str) -> String {
    posts::list(&r.paths).expect("list").posts.into_iter().find(|p| p.name == name).expect("listed").version
}

#[test]
fn version_is_the_sha256_of_the_bytes() {
    assert_eq!(version_of(b""), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    assert_eq!(version_of("東京".as_bytes()).len(), 64);
    assert_ne!(version_of(b"a\n"), version_of(b"a\r\n"));
}

#[test]
fn save_with_the_current_version_writes_and_returns_the_new_version() {
    let r = repo();
    write_post(&r, "tokyo.md", "---\ntitle: 東京\n---\n舊的\n");
    let base = version(&r, "tokyo");
    let next = posts::save(&r.paths, "tokyo", "---\ntitle: 東京\n---\n新的\n", &base).expect("save");
    assert_eq!(read_post(&r, "tokyo.md"), "---\ntitle: 東京\n---\n新的\n");
    assert_eq!(next, version_of("---\ntitle: 東京\n---\n新的\n".as_bytes()));
    assert_eq!(next, version(&r, "tokyo"));
}

#[test]
fn save_after_an_outside_edit_is_a_conflict_carrying_the_outside_text() {
    let r = repo();
    write_post(&r, "tokyo.md", "原本\n");
    let base = version(&r, "tokyo");
    write_post(&r, "tokyo.md", "外面改的\n");
    let err = posts::save(&r.paths, "tokyo", "app 裡的\n", &base).expect_err("conflict");
    assert_eq!(
        err,
        PostError::Conflict { text: "外面改的\n".to_string(), version: version_of("外面改的\n".as_bytes()) }
    );
    assert_eq!(read_post(&r, "tokyo.md"), "外面改的\n");
}

#[test]
fn saving_twice_with_the_same_old_base_conflicts_the_second_time() {
    let r = repo();
    write_post(&r, "a.md", "0\n");
    let base = version(&r, "a");
    posts::save(&r.paths, "a", "1\n", &base).expect("first");
    let err = posts::save(&r.paths, "a", "2\n", &base).expect_err("second");
    assert!(matches!(err, PostError::Conflict { ref text, .. } if text == "1\n"), "{err:?}");
    assert_eq!(read_post(&r, "a.md"), "1\n");
}

#[test]
fn saving_a_post_deleted_outside_is_not_found_and_does_not_recreate_it() {
    let r = repo();
    write_post(&r, "a.md", "0\n");
    let base = version(&r, "a");
    std::fs::remove_file(post_path(&r, "a.md")).expect("rm");
    assert_eq!(posts::save(&r.paths, "a", "1\n", &base), Err(PostError::NotFound));
    assert!(entries(&r.paths.posts_dir()).is_empty());
}

#[test]
fn a_failed_save_keeps_the_old_file_and_leaves_no_temporary_file() {
    let r = repo();
    write_post(&r, "a.md", "原本\n");
    let base = version(&r, "a");
    let err = posts::save_with(&r.paths, "a", "新的\n", &base, &mut |SaveStep::Written| Err(io::Error::other("boom")))
        .expect_err("injected");
    assert!(matches!(err, PostError::Failed { .. }), "{err:?}");
    assert_eq!(read_post(&r, "a.md"), "原本\n");
    assert_eq!(entries(&r.paths.posts_dir()), vec!["a.md".to_string()]);
}

#[cfg(unix)]
fn read_only(dir: &Path, on: bool) {
    use std::os::unix::fs::PermissionsExt;
    std::fs::set_permissions(dir, std::fs::Permissions::from_mode(if on { 0o555 } else { 0o755 })).expect("chmod");
}

#[cfg(unix)]
#[test]
fn save_into_a_read_only_folder_fails_and_keeps_the_old_file() {
    let r = repo();
    write_post(&r, "a.md", "原本\n");
    let base = version(&r, "a");
    read_only(&r.paths.posts_dir(), true);
    let result = posts::save(&r.paths, "a", "新的\n", &base);
    read_only(&r.paths.posts_dir(), false);
    assert!(matches!(result, Err(PostError::Failed { .. })), "{result:?}");
    assert_eq!(read_post(&r, "a.md"), "原本\n");
    assert_eq!(entries(&r.paths.posts_dir()), vec!["a.md".to_string()]);
}

#[test]
fn clean_leftovers_removes_unfinished_post_writes_but_not_posts() {
    let r = repo();
    write_post(&r, "a.md", "a\n");
    write_post(&r, ".tmp-a.part", "half");
    write_post(&r, ".tmp-b.md", "not ours\n");
    write_post(&r, "notes.part", "not ours\n");
    assert_eq!(clean_leftovers(&r.paths).expect("clean"), 1);
    assert_eq!(entries(&r.paths.posts_dir()), vec![".tmp-b.md".to_string(), "a.md".to_string(), "notes.part".to_string()]);
    assert_eq!(clean_leftovers(&r.paths).expect("again"), 0);
}

#[test]
fn clean_leftovers_without_a_posts_folder_is_fine() {
    let r = repo();
    std::fs::remove_dir_all(r.paths.posts_dir()).expect("rm");
    assert_eq!(clean_leftovers(&r.paths).expect("clean"), 0);
}

#[test]
fn create_writes_a_new_post_and_returns_its_version() {
    let r = repo();
    let v = posts::create(&r.paths, "2026-12-10", "---\ntitle: 新\n---\n").expect("create");
    assert_eq!(read_post(&r, "2026-12-10.md"), "---\ntitle: 新\n---\n");
    assert_eq!(v, version(&r, "2026-12-10"));
}

#[test]
fn create_makes_the_posts_folder_when_it_is_missing() {
    let r = repo();
    std::fs::remove_dir_all(r.paths.posts_dir()).expect("rm");
    posts::create(&r.paths, "a", "a\n").expect("create");
    assert_eq!(read_post(&r, "a.md"), "a\n");
}

#[test]
fn create_over_an_existing_post_is_exists_and_keeps_it() {
    let r = repo();
    write_post(&r, "2026-12-10.md", "原本\n");
    assert_eq!(posts::create(&r.paths, "2026-12-10", "新的\n"), Err(PostError::Exists));
    assert_eq!(read_post(&r, "2026-12-10.md"), "原本\n");
}

#[test]
fn slugs_only_accept_lowercase_ascii_words_joined_by_single_dashes() {
    for good in ["a", "2026-12-10", "2026-12-10-2", "tokyo-night", "x1"] {
        assert!(PostSlug::parse(good).is_some(), "{good}");
    }
    for bad in ["", "../x", "a/b", "a\\b", "A", ".x", "-a", "a-", "a--b", "a b", "東京", "a.md", "a_b", "a\0"] {
        assert!(PostSlug::parse(bad).is_none(), "{bad:?}");
    }
}

#[test]
fn create_with_a_bad_slug_is_invalid_and_writes_nothing() {
    let r = repo();
    for bad in ["../x", "a/b", "A", ".x", ""] {
        assert_eq!(posts::create(&r.paths, bad, "x"), Err(PostError::Invalid), "{bad}");
    }
    assert!(entries(&r.paths.posts_dir()).is_empty());
    assert!(entries(&r.paths.root().join("site/src/content")).iter().all(|n| n == "posts"));
}

#[test]
fn existing_names_may_be_hand_written_but_cannot_leave_the_folder() {
    let r = repo();
    write_post(&r, "My_Post.md", "a\n");
    let base = version(&r, "My_Post");
    posts::save(&r.paths, "My_Post", "b\n", &base).expect("save hand-written name");
    for bad in ["../x", "a/b", "a\\b", ".tmp-a", "", ".."] {
        assert_eq!(posts::save(&r.paths, bad, "x", &base), Err(PostError::Invalid), "{bad}");
        assert_eq!(posts::delete(&r.paths, bad), Err(PostError::Invalid), "{bad}");
    }
}

#[test]
fn rename_moves_the_file_and_keeps_its_bytes() {
    let r = repo();
    write_post(&r, "2026-12-10.md", "內容\r\n");
    let base = version(&r, "2026-12-10");
    posts::rename(&r.paths, "2026-12-10", "tokyo-night", &base).expect("rename");
    assert_eq!(entries(&r.paths.posts_dir()), vec!["tokyo-night.md".to_string()]);
    assert_eq!(read_post(&r, "tokyo-night.md"), "內容\r\n");
}

#[test]
fn rename_onto_an_existing_post_is_exists_and_changes_nothing() {
    let r = repo();
    write_post(&r, "a.md", "a\n");
    write_post(&r, "b.md", "b\n");
    let base = version(&r, "a");
    assert_eq!(posts::rename(&r.paths, "a", "b", &base), Err(PostError::Exists));
    assert_eq!(read_post(&r, "a.md"), "a\n");
    assert_eq!(read_post(&r, "b.md"), "b\n");
}

#[test]
fn rename_after_an_outside_edit_is_a_conflict() {
    let r = repo();
    write_post(&r, "a.md", "a\n");
    let base = version(&r, "a");
    write_post(&r, "a.md", "外面\n");
    let err = posts::rename(&r.paths, "a", "b", &base).expect_err("conflict");
    assert!(matches!(err, PostError::Conflict { ref text, .. } if text == "外面\n"), "{err:?}");
    assert_eq!(entries(&r.paths.posts_dir()), vec!["a.md".to_string()]);
}

#[test]
fn rename_to_a_bad_slug_is_invalid_and_of_a_missing_post_is_not_found() {
    let r = repo();
    write_post(&r, "a.md", "a\n");
    let base = version(&r, "a");
    for bad in ["../b", "B", "b.md", ""] {
        assert_eq!(posts::rename(&r.paths, "a", bad, &base), Err(PostError::Invalid), "{bad}");
    }
    assert_eq!(posts::rename(&r.paths, "missing", "b", &base), Err(PostError::NotFound));
    assert_eq!(entries(&r.paths.posts_dir()), vec!["a.md".to_string()]);
}

#[test]
fn delete_removes_only_that_post() {
    let r = repo();
    write_post(&r, "a.md", "a\n");
    write_post(&r, "b.md", "b\n");
    posts::delete(&r.paths, "a").expect("delete");
    assert_eq!(entries(&r.paths.posts_dir()), vec!["b.md".to_string()]);
    assert_eq!(posts::delete(&r.paths, "a"), Err(PostError::NotFound));
}

#[test]
fn list_shows_only_markdown_files_at_the_top_of_the_posts_folder() {
    let r = repo();
    write_post(&r, "b.md", "b\n");
    write_post(&r, "a.md", "a\n");
    write_post(&r, "2024/old.md", "old\n");
    write_post(&r, "notes.txt", "x\n");
    write_post(&r, ".tmp-c.part", "half");
    write_post(&r, ".hidden.md", "h\n");
    std::fs::create_dir(post_path(&r, "dir.md")).expect("dir named .md");
    assert_eq!(listed(&r), vec![("a".into(), "a\n".into(), false), ("b".into(), "b\n".into(), false)]);
}

#[test]
fn list_reports_markdown_in_subfolders_separately_because_the_site_builds_them_too() {
    let r = repo();
    write_post(&r, "a.md", "a\n");
    write_post(&r, "2024/old.md", "old\n");
    write_post(&r, "2024/deep/older.md", "older\n");
    write_post(&r, "2024/notes.txt", "x\n");
    write_post(&r, "2024/.hidden.md", "h\n");
    write_post(&r, ".git-like/x.md", "h\n");
    std::fs::write(post_path(&r, "2024/big5.md"), [0xff, 0xfe, 0x00, 0xd8]).expect("write");
    let list = posts::list(&r.paths).expect("list");
    assert_eq!(list.posts.iter().map(|p| p.name.as_str()).collect::<Vec<_>>(), vec!["a"]);
    let nested: Vec<(String, String)> = list.nested.into_iter().map(|p| (p.name, p.text)).collect();
    assert_eq!(nested, vec![("2024/deep/older".into(), "older\n".into()), ("2024/old".into(), "old\n".into())]);
    assert_eq!(list.unreadable, vec!["2024/big5.md".to_string()]);
}

#[test]
fn list_of_a_missing_posts_folder_is_empty() {
    let r = repo();
    std::fs::remove_dir_all(r.paths.posts_dir()).expect("rm");
    let list = posts::list(&r.paths).expect("list");
    assert!(list.posts.is_empty() && list.unreadable.is_empty());
}

const TAIPEI: &str = "---\ntitle: 台北的雨\n---\n今天下雨了，走到車站。\n";

fn big5(text: &str) -> Vec<u8> {
    let (bytes, _, lossy) = encoding_rs::BIG5.encode(text);
    assert!(!lossy);
    bytes.into_owned()
}

#[test]
fn list_decodes_posts_saved_in_another_encoding_and_says_which() {
    let r = repo();
    let bytes = big5(TAIPEI);
    std::fs::write(post_path(&r, "big5.md"), &bytes).expect("write");
    let utf16: Vec<u8> = [0xff, 0xfe].into_iter().chain("---\ntitle: 東京\n---\n".encode_utf16().flat_map(u16::to_le_bytes)).collect();
    std::fs::write(post_path(&r, "utf16.md"), &utf16).expect("write");
    write_post(&r, "ok.md", "ok\n");
    let list = posts::list(&r.paths).expect("list");
    assert!(list.unreadable.is_empty(), "{:?}", list.unreadable);
    let found: Vec<_> = list.posts.iter().map(|p| (p.name.as_str(), p.text.as_str(), p.encoding.as_deref())).collect();
    assert_eq!(found, vec![("big5", TAIPEI, Some("Big5")), ("ok", "ok\n", None), ("utf16", "---\ntitle: 東京\n---\n", Some("UTF-16LE"))]);
    assert_eq!(list.posts[0].version, version_of(&bytes));
}

#[test]
fn saving_a_post_in_another_encoding_writes_utf8() {
    let r = repo();
    let bytes = big5(TAIPEI);
    std::fs::write(post_path(&r, "big5.md"), &bytes).expect("write");
    let saved = posts::save(&r.paths, "big5", &format!("{TAIPEI}再寫一句。\n"), &version_of(&bytes)).expect("save");
    assert_eq!(read_post(&r, "big5.md"), format!("{TAIPEI}再寫一句。\n"));
    let list = posts::list(&r.paths).expect("list");
    assert_eq!((list.posts[0].encoding.as_deref(), list.posts[0].version.as_str()), (None, saved.as_str()));
}

fn git(dir: &Path, args: &[&str]) {
    let out = Command::new("git").args(args).current_dir(dir).output().expect("git");
    assert!(out.status.success(), "git {args:?}: {}", String::from_utf8_lossy(&out.stderr));
}

fn git_repo(r: &Repo) {
    let root = r.paths.root();
    git(root, &["init", "-q", "-b", "main"]);
    git(root, &["config", "user.name", "test"]);
    git(root, &["config", "user.email", "test@example.invalid"]);
    git(root, &["config", "commit.gpgsign", "false"]);
}

fn publish_with_origin(r: &Repo) -> TempDir {
    let origin = tempfile::tempdir().expect("origin");
    git(origin.path(), &["init", "-q", "--bare", "-b", "main"]);
    let root = r.paths.root();
    git(root, &["add", "-A"]);
    git(root, &["commit", "-q", "-m", "publish"]);
    git(root, &["remote", "add", "origin", origin.path().to_str().expect("utf8")]);
    git(root, &["push", "-q", "origin", "main"]);
    git(root, &["fetch", "-q", "origin"]);
    origin
}

#[test]
fn published_means_the_file_is_on_origin_main() {
    let r = repo();
    git_repo(&r);
    write_post(&r, "old.md", "old\n");
    write_post(&r, "2024/nested.md", "n\n");
    let _origin = publish_with_origin(&r);
    write_post(&r, "new.md", "new\n");
    write_post(&r, "committed.md", "c\n");
    git(r.paths.root(), &["add", "-A"]);
    git(r.paths.root(), &["commit", "-q", "-m", "local only"]);
    let published: Vec<(String, bool)> = listed(&r).into_iter().map(|(n, _, p)| (n, p)).collect();
    assert_eq!(published, vec![("committed".into(), false), ("new".into(), false), ("old".into(), true)]);
}

#[test]
fn nothing_is_published_without_origin_main() {
    let r = repo();
    write_post(&r, "a.md", "a\n");
    assert!(listed(&r).iter().all(|(_, _, p)| !p));
    git_repo(&r);
    git(r.paths.root(), &["add", "-A"]);
    git(r.paths.root(), &["commit", "-q", "-m", "local"]);
    assert!(listed(&r).iter().all(|(_, _, p)| !p));
}

#[test]
fn a_published_post_cannot_be_renamed() {
    let r = repo();
    git_repo(&r);
    write_post(&r, "old.md", "old\n");
    let _origin = publish_with_origin(&r);
    let base = version(&r, "old");
    assert_eq!(posts::rename(&r.paths, "old", "new", &base), Err(PostError::Locked));
    assert_eq!(entries(&r.paths.posts_dir()), vec!["old.md".to_string()]);
    let saved = posts::save(&r.paths, "old", "edited\n", &base).expect("published posts can still be edited");
    posts::delete(&r.paths, "old").expect("and deleted");
    assert_eq!(saved.len(), 64);
}

fn photo(r: &Repo) {
    std::fs::write(r.paths.data_dir().join(format!("{PHOTO}.json")), "{}").expect("json");
    std::fs::create_dir_all(r.paths.images_dir().join(PHOTO)).expect("images");
}

#[test]
fn removing_a_photo_waits_for_a_post_save_that_holds_the_lock_and_then_sees_it() {
    let r = repo();
    photo(&r);
    write_post(&r, "a.md", "沒有照片\n");
    let base = version(&r, "a");
    let paths = r.paths.clone();
    let mut remover = None;
    posts::save_with(&r.paths, "a", &format!("![](photo:{PHOTO})\n"), &base, &mut |SaveStep::Written| {
        let paths = paths.clone();
        remover = Some(std::thread::spawn(move || remove_photo(&paths, PHOTO)));
        std::thread::sleep(std::time::Duration::from_millis(100));
        Ok(())
    })
    .expect("save");
    let removed = remover.expect("started").join().expect("join");
    assert!(matches!(removed, Err(RemoveError::Blocked { ref posts }) if posts == &["a.md".to_string()]), "{removed:?}");
    assert!(r.paths.images_dir().join(PHOTO).exists());
}

#[test]
fn concurrent_saves_of_one_post_never_lose_a_write_silently() {
    let r = repo();
    write_post(&r, "a.md", "0\n");
    let base = version(&r, "a");
    let outcomes: Vec<bool> = std::thread::scope(|s| {
        let workers: Vec<_> = ["甲\n", "乙\n"]
            .into_iter()
            .map(|text| {
                let paths = &r.paths;
                let base = base.clone();
                s.spawn(move || posts::save(paths, "a", text, &base).is_ok())
            })
            .collect();
        workers.into_iter().map(|w| w.join().expect("join")).collect()
    });
    assert_eq!(outcomes.iter().filter(|ok| **ok).count(), 1, "{outcomes:?}");
    assert_eq!(entries(&r.paths.posts_dir()), vec!["a.md".to_string()]);
}

#[test]
fn a_published_post_with_a_decomposed_file_name_is_published_and_locked() {
    let r = repo();
    git_repo(&r);
    let decomposed = "cafe\u{301}";
    write_post(&r, &format!("{decomposed}.md"), "c\n");
    let _origin = publish_with_origin(&r);
    let on_disk = posts::list(&r.paths).expect("list").posts;
    assert_eq!(on_disk.len(), 1);
    assert!(on_disk[0].published, "{:?}", on_disk[0].name.as_bytes());
    let base = on_disk[0].version.clone();
    assert_eq!(posts::rename(&r.paths, &on_disk[0].name, "cafe", &base), Err(PostError::Locked));
    assert_eq!(entries(&r.paths.posts_dir()).len(), 1);
}

#[test]
fn an_outside_save_in_another_encoding_is_a_conflict_with_the_decoded_text() {
    let r = repo();
    write_post(&r, "big5.md", "---\ntitle: 台北\n---\n");
    let base = version(&r, "big5");
    let bytes = big5(TAIPEI);
    std::fs::write(post_path(&r, "big5.md"), &bytes).expect("write");
    let conflict = PostError::Conflict { text: TAIPEI.to_string(), version: version_of(&bytes) };
    assert_eq!(posts::save(&r.paths, "big5", "app\n", &base), Err(conflict.clone()));
    assert_eq!(posts::rename(&r.paths, "big5", "taipei", &base), Err(conflict));
    assert_eq!(std::fs::read(post_path(&r, "big5.md")).expect("read"), bytes);
    assert_eq!(entries(&r.paths.posts_dir()), vec!["big5.md".to_string()]);
}

#[cfg(unix)]
#[test]
fn a_post_that_cannot_be_read_is_listed_as_unreadable_without_hiding_the_others() {
    use std::os::unix::fs::PermissionsExt;
    let r = repo();
    write_post(&r, "a.md", "a\n");
    write_post(&r, "b.md", "b\n");
    std::fs::set_permissions(post_path(&r, "b.md"), std::fs::Permissions::from_mode(0o000)).expect("chmod");
    let list = posts::list(&r.paths);
    std::fs::set_permissions(post_path(&r, "b.md"), std::fs::Permissions::from_mode(0o644)).expect("chmod back");
    let list = list.expect("list");
    assert_eq!(list.posts.iter().map(|p| p.name.as_str()).collect::<Vec<_>>(), vec!["a"]);
    assert_eq!(list.unreadable, vec!["b.md".to_string()]);
}

#[test]
fn renaming_only_the_case_of_a_hand_written_name_works() {
    let r = repo();
    write_post(&r, "Tokyo.md", "t\n");
    let base = version(&r, "Tokyo");
    posts::rename(&r.paths, "Tokyo", "tokyo", &base).expect("rename");
    assert_eq!(entries(&r.paths.posts_dir()), vec!["tokyo.md".to_string()]);
    assert_eq!(read_post(&r, "tokyo.md"), "t\n");
}

#[test]
fn renaming_the_case_onto_a_different_post_on_a_case_sensitive_disk_is_exists() {
    let r = repo();
    write_post(&r, "Tokyo.md", "upper\n");
    write_post(&r, "tokyo.md", "lower\n");
    if entries(&r.paths.posts_dir()).len() < 2 {
        return;
    }
    let base = version(&r, "Tokyo");
    assert_eq!(posts::rename(&r.paths, "Tokyo", "tokyo", &base), Err(PostError::Exists));
    assert_eq!(read_post(&r, "Tokyo.md"), "upper\n");
    assert_eq!(read_post(&r, "tokyo.md"), "lower\n");
}

#[test]
fn slugs_have_a_length_limit_that_leaves_room_for_the_temporary_file() {
    let longest = "a".repeat(posts::MAX_SLUG_LEN);
    assert!(PostSlug::parse(&longest).is_some());
    assert!(PostSlug::parse(&format!("{longest}a")).is_none());
    let r = repo();
    posts::create(&r.paths, &longest, "x\n").expect("the longest slug can be created");
    assert_eq!(posts::create(&r.paths, &"a".repeat(250), "x\n"), Err(PostError::Invalid));
}

#[test]
fn names_that_mean_something_else_on_windows_are_invalid() {
    for bad in ["C:x", "x:y", "CON", "con", "Nul", "com1", "LPT9", "aux.draft", "prn "] {
        assert!(posts::PostName::parse(bad).is_none(), "{bad:?}");
    }
    for good in ["console", "com", "lpt", "auxiliary", "café", "My_Post"] {
        assert!(posts::PostName::parse(good).is_some(), "{good:?}");
    }
}

#[test]
fn a_post_that_is_not_utf8_does_not_stop_removing_photos_and_still_blocks_its_own() {
    let r = repo();
    photo(&r);
    std::fs::write(post_path(&r, "old.md"), [0xa5, 0x78, 0x0a]).expect("write");
    remove_photo(&r.paths, PHOTO).expect("remove");
    photo(&r);
    let mut uses = vec![0xa5, 0x78];
    uses.extend_from_slice(format!(" ![](photo:{PHOTO})\n").as_bytes());
    std::fs::write(post_path(&r, "uses.md"), uses).expect("write");
    let removed = remove_photo(&r.paths, PHOTO);
    assert!(matches!(removed, Err(RemoveError::Blocked { ref posts }) if posts == &["uses.md".to_string()]), "{removed:?}");
}

#[test]
fn a_utf16_post_that_uses_a_photo_blocks_removing_it() {
    let r = repo();
    photo(&r);
    let text = format!("---\ntitle: 東京\n---\n![](photo:{PHOTO})\n");
    let utf16: Vec<u8> = [0xff, 0xfe].into_iter().chain(text.encode_utf16().flat_map(u16::to_le_bytes)).collect();
    std::fs::write(post_path(&r, "utf16.md"), utf16).expect("write");
    let removed = remove_photo(&r.paths, PHOTO);
    assert!(matches!(removed, Err(RemoveError::Blocked { ref posts }) if posts == &["utf16.md".to_string()]), "{removed:?}");
}
