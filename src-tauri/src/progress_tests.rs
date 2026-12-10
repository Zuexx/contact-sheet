use std::time::{Duration, Instant};

use serde_json::json;

use crate::progress::{ApiCache, Checks, ci_checks, live_checks, parse_version, repo_slug, site_time_zone, site_url};

#[test]
fn slug_from_common_remote_urls() {
    let want = Some(("Zuexx".to_string(), "contact-sheet".to_string()));
    assert_eq!(repo_slug("https://github.com/Zuexx/contact-sheet.git"), want);
    assert_eq!(repo_slug("https://github.com/Zuexx/contact-sheet"), want);
    assert_eq!(repo_slug("git@github.com:Zuexx/contact-sheet.git"), want);
    assert_eq!(repo_slug("ssh://git@github.com/Zuexx/contact-sheet.git"), want);
    assert_eq!(repo_slug("https://token@github.com/Zuexx/contact-sheet.git/"), want);
}

#[test]
fn non_github_remotes_have_no_slug() {
    assert_eq!(repo_slug("/tmp/origin.git"), None);
    assert_eq!(repo_slug("https://gitlab.com/a/b.git"), None);
    assert_eq!(repo_slug("https://github.com/only-owner"), None);
    assert_eq!(repo_slug("https://github.com/a/b/c"), None);
    assert_eq!(repo_slug("https://github.com/a/b?x=../../etc"), None);
}

fn run(name: &str, status: &str, conclusion: Option<&str>) -> serde_json::Value {
    json!({ "name": name, "status": status, "conclusion": conclusion, "html_url": format!("https://github.com/x/y/runs/{name}") })
}

#[test]
fn ci_is_pending_until_every_run_finishes() {
    assert_eq!(ci_checks(&json!({ "check_runs": [] })), Checks::Pending);
    let body = json!({ "check_runs": [run("deny", "completed", Some("success")), run("test", "in_progress", None)] });
    assert_eq!(ci_checks(&body), Checks::Pending);
}

#[test]
fn ci_passes_when_all_runs_succeed_or_skip() {
    let body = json!({ "check_runs": [run("deny", "completed", Some("success")), run("x", "completed", Some("skipped")), run("y", "completed", Some("neutral"))] });
    assert_eq!(ci_checks(&body), Checks::Passed);
}

#[test]
fn ci_fails_on_the_first_bad_run_even_while_others_run() {
    let body = json!({ "check_runs": [run("test", "in_progress", None), run("e2e", "completed", Some("failure"))] });
    assert_eq!(ci_checks(&body), Checks::Failed { url: "https://github.com/x/y/runs/e2e".to_string() });
    let cancelled = json!({ "check_runs": [run("t", "completed", Some("timed_out"))] });
    assert!(matches!(ci_checks(&cancelled), Checks::Failed { .. }));
}

#[test]
fn unreadable_api_answers_are_unknown() {
    assert_eq!(ci_checks(&json!({ "message": "API rate limit exceeded" })), Checks::Unknown);
}

#[test]
fn cache_answers_the_same_key_within_the_window() {
    let cache = ApiCache::new(Duration::from_secs(90));
    let t0 = Instant::now();
    let calls = std::cell::Cell::new(0);
    let ask = |now| cache.get_or("ci:abc", now, || { calls.set(calls.get() + 1); Checks::Pending });
    assert_eq!(ask(t0), Checks::Pending);
    assert_eq!(ask(t0 + Duration::from_secs(89)), Checks::Pending);
    assert_eq!(calls.get(), 1);
    ask(t0 + Duration::from_secs(91));
    assert_eq!(calls.get(), 2);
}

#[test]
fn cache_asks_again_for_a_new_key_and_never_keeps_unknown() {
    let cache = ApiCache::new(Duration::from_secs(90));
    let t0 = Instant::now();
    let mut calls = 0;
    cache.get_or("ci:abc", t0, || { calls += 1; Checks::Pending });
    cache.get_or("ci:def", t0, || { calls += 1; Checks::Pending });
    assert_eq!(calls, 2);
    cache.get_or("ci:ghi", t0, || { calls += 1; Checks::Unknown });
    cache.get_or("ci:ghi", t0, || { calls += 1; Checks::Unknown });
    assert_eq!(calls, 4);
}

#[test]
fn site_url_comes_from_site_json() {
    let dir = tempfile::tempdir().expect("tempdir");
    assert_eq!(site_url(dir.path()), None);
    let file = dir.path().join("site/src/data/site.json");
    std::fs::create_dir_all(file.parent().expect("parent")).expect("mkdir");
    std::fs::write(&file, r#"{ "url": "https://zuexx.pages.dev/" }"#).expect("write");
    assert_eq!(site_url(dir.path()), Some("https://zuexx.pages.dev".to_string()));
    std::fs::write(&file, r#"{ "url": "http://insecure.example" }"#).expect("write");
    assert_eq!(site_url(dir.path()), None);
}

#[test]
fn the_site_project_has_a_site_json() {
    let repo = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("..");
    assert!(site_url(&repo).is_some(), "site/src/data/site.json 要有 https 網址，astro.config.ts 和 app 都讀它");
}

#[test]
fn version_txt_is_a_commit_sha() {
    assert_eq!(parse_version("ABCDEF0123456789abcdef0123456789abcdef01\n"), Some("abcdef0123456789abcdef0123456789abcdef01".to_string()));
    assert_eq!(parse_version("\n"), None);
    assert_eq!(parse_version("<html>"), None);
    assert_eq!(parse_version("abc"), None);
}

fn git(dir: &std::path::Path, args: &[&str]) -> String {
    let out = std::process::Command::new("git")
        .args(["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false"])
        .args(args)
        .current_dir(dir)
        .output()
        .expect("git");
    assert!(out.status.success(), "{}", String::from_utf8_lossy(&out.stderr));
    String::from_utf8_lossy(&out.stdout).trim().to_string()
}

#[test]
fn live_when_the_deployed_commit_contains_the_published_one() {
    let dir = tempfile::tempdir().expect("tempdir");
    git(dir.path(), &["init", "-q", "-b", "main"]);
    git(dir.path(), &["commit", "-q", "--allow-empty", "-m", "old"]);
    let old = git(dir.path(), &["rev-parse", "HEAD"]);
    git(dir.path(), &["commit", "-q", "--allow-empty", "-m", "published"]);
    let published = git(dir.path(), &["rev-parse", "HEAD"]);
    git(dir.path(), &["commit", "-q", "--allow-empty", "-m", "merge"]);
    let merge = git(dir.path(), &["rev-parse", "HEAD"]);

    assert_eq!(live_checks(dir.path(), &published, None), Checks::Unknown);
    assert_eq!(live_checks(dir.path(), &published, Some(&old)), Checks::Pending);
    assert_eq!(live_checks(dir.path(), &published, Some(&published)), Checks::Passed);
    assert_eq!(live_checks(dir.path(), &published, Some(&merge)), Checks::Passed);
    assert_eq!(live_checks(dir.path(), &published, Some("0123456789abcdef0123456789abcdef01234567")), Checks::Pending);
}

#[test]
fn site_time_zone_comes_from_site_json_and_defaults_to_taipei() {
    let dir = tempfile::tempdir().expect("tempdir");
    assert_eq!(site_time_zone(dir.path()), "Asia/Taipei");
    let data = dir.path().join("site/src/data");
    std::fs::create_dir_all(&data).expect("mkdir");
    std::fs::write(data.join("site.json"), r#"{ "timeZone": "Asia/Tokyo" }"#).expect("write");
    assert_eq!(site_time_zone(dir.path()), "Asia/Tokyo");
    for broken in [r#"{ "timeZone": "" }"#, r#"{ "timeZone": 9 }"#, "{", "{}"] {
        std::fs::write(data.join("site.json"), broken).expect("write");
        assert_eq!(site_time_zone(dir.path()), "Asia/Taipei", "{broken}");
    }
}
