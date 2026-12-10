use std::path::Path;
use std::process::Command;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::Serialize;
use serde_json::Value;

use crate::publish::Remote;

pub const API_INTERVAL: Duration = Duration::from_secs(90);

#[derive(Serialize, specta::Type, Clone, Debug, PartialEq, Eq)]
#[serde(tag = "kind")]
pub enum Checks {
    Unknown,
    Pending,
    Failed { url: String },
    Passed,
}

fn is_name(s: &str) -> bool {
    !s.is_empty() && s.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.')) && s != "." && s != ".."
}

pub fn repo_slug(remote: &str) -> Option<(String, String)> {
    let rest = remote
        .strip_prefix("git@github.com:")
        .or_else(|| remote.strip_prefix("ssh://git@github.com/"))
        .or_else(|| {
            let after_scheme = remote.strip_prefix("https://")?;
            let host_and_path = after_scheme.split_once('@').map_or(after_scheme, |(_, h)| h);
            host_and_path.strip_prefix("github.com/")
        })?;
    let rest = rest.trim_end_matches('/');
    let rest = rest.strip_suffix(".git").unwrap_or(rest);
    let (owner, name) = rest.split_once('/')?;
    (is_name(owner) && is_name(name)).then(|| (owner.to_string(), name.to_string()))
}

const BAD: [&str; 5] = ["failure", "cancelled", "timed_out", "action_required", "startup_failure"];
const GOOD: [&str; 3] = ["success", "skipped", "neutral"];

fn runs(body: &Value) -> Option<&Vec<Value>> {
    body.get("check_runs")?.as_array()
}

fn text<'a>(v: &'a Value, key: &str) -> &'a str {
    v.get(key).and_then(Value::as_str).unwrap_or("")
}

pub fn ci_checks(body: &Value) -> Checks {
    let Some(runs) = runs(body) else { return Checks::Unknown };
    if let Some(bad) = runs.iter().find(|r| BAD.contains(&text(r, "conclusion"))) {
        return Checks::Failed { url: text(bad, "html_url").to_string() };
    }
    let done = !runs.is_empty() && runs.iter().all(|r| text(r, "status") == "completed" && GOOD.contains(&text(r, "conclusion")));
    if done { Checks::Passed } else { Checks::Pending }
}

pub struct ApiCache {
    window: Duration,
    last: Mutex<Option<(String, Instant, Checks)>>,
}

impl ApiCache {
    pub fn new(window: Duration) -> Self {
        Self { window, last: Mutex::new(None) }
    }

    pub fn get_or(&self, key: &str, now: Instant, ask: impl FnOnce() -> Checks) -> Checks {
        if let Ok(guard) = self.last.lock()
            && let Some((k, at, checks)) = guard.as_ref()
            && k == key
            && now.saturating_duration_since(*at) < self.window
        {
            return checks.clone();
        }
        let fresh = ask();
        if fresh != Checks::Unknown
            && let Ok(mut guard) = self.last.lock()
        {
            *guard = Some((key.to_string(), now, fresh.clone()));
        }
        fresh
    }
}

impl Default for ApiCache {
    fn default() -> Self {
        Self::new(API_INTERVAL)
    }
}

fn curl(url: &str, accept: &str) -> Result<Vec<u8>, String> {
    let mut cmd = Command::new("curl");
    let accept = format!("Accept: {accept}");
    cmd.args(["-sS", "-f", "-L", "-m", "10", "-H", &accept, "-H", "User-Agent: contact-sheet-app", url]);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    let out = cmd.output().map_err(|e| e.to_string())?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    Ok(out.stdout)
}

fn get_json(url: &str) -> Result<Value, String> {
    serde_json::from_slice(&curl(url, "application/vnd.github+json")?).map_err(|e| e.to_string())
}

fn api(owner: &str, name: &str, sha: &str, what: &str) -> Result<Value, String> {
    if !sha.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err(format!("bad sha {sha}"));
    }
    get_json(&format!("https://api.github.com/repos/{owner}/{name}/commits/{sha}/{what}"))
}

pub fn ci_for(slug: &(String, String), sha: &str) -> Checks {
    match api(&slug.0, &slug.1, sha, "check-runs") {
        Ok(body) => ci_checks(&body),
        Err(e) => {
            log::info!("github check-runs: {e}");
            Checks::Unknown
        }
    }
}

pub fn slug_of(repo: &Path) -> Option<(String, String)> {
    let url = crate::publish::git(repo, &["remote", "get-url", "origin"]).ok()?;
    repo_slug(String::from_utf8_lossy(&url).trim())
}

#[derive(Serialize, specta::Type, Clone, Debug, PartialEq, Eq)]
pub struct Progress {
    pub remote: Remote,
    pub checks: Checks,
}

pub fn site_url(repo: &Path) -> Option<String> {
    let text = std::fs::read_to_string(repo.join("site/src/data/site.json")).ok()?;
    let url = serde_json::from_str::<Value>(&text).ok()?.get("url")?.as_str()?.trim_end_matches('/').to_string();
    url.starts_with("https://").then_some(url)
}

pub const DEFAULT_TIME_ZONE: &str = "Asia/Taipei";

pub fn site_time_zone(repo: &Path) -> String {
    std::fs::read_to_string(repo.join("site/src/data/site.json"))
        .ok()
        .and_then(|text| serde_json::from_str::<Value>(&text).ok())
        .and_then(|site| site.get("timeZone")?.as_str().map(str::to_string))
        .filter(|zone| !zone.is_empty())
        .unwrap_or_else(|| DEFAULT_TIME_ZONE.to_string())
}

pub fn parse_version(body: &str) -> Option<String> {
    let sha = body.trim();
    (sha.len() >= 7 && sha.len() <= 64 && sha.chars().all(|c| c.is_ascii_hexdigit())).then(|| sha.to_ascii_lowercase())
}

pub fn live_checks(repo: &Path, head: &str, live: Option<&str>) -> Checks {
    let Some(live) = live else { return Checks::Unknown };
    if crate::publish::contains_commit(repo, head, live) { Checks::Passed } else { Checks::Pending }
}

fn live_sha(repo: &Path) -> Option<String> {
    let url = site_url(repo)?;
    match curl(&format!("{url}/version.txt"), "text/plain") {
        Ok(body) => parse_version(&String::from_utf8_lossy(&body)),
        Err(e) => {
            log::info!("site version: {e}");
            None
        }
    }
}

pub fn progress(repo: &Path, cache: &ApiCache, now: Instant) -> Result<Progress, String> {
    let fetched = crate::publish::fetch(repo).map_err(|e| log::info!("fetch: {e}")).is_ok();
    let remote = crate::publish::remote(repo)?;
    let checks = match &remote {
        _ if !fetched => Checks::Unknown,
        Remote::NotPushed => Checks::Unknown,
        Remote::Pushed { sha } => match slug_of(repo) {
            Some(slug) => cache.get_or(&format!("ci:{sha}"), now, || ci_for(&slug, sha)),
            None => Checks::Unknown,
        },
        Remote::Merged { sha } => live_checks(repo, sha, live_sha(repo).as_deref()),
    };
    Ok(Progress { remote, checks })
}
