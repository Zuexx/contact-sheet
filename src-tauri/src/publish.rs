use std::collections::BTreeSet;
use std::path::Path;
use std::process::Command;

use serde::Serialize;

use crate::photo::store::PhotoId;

pub const CONTENT_PATHS: [&str; 3] = ["site/src/data/photos", "site/public/photos", "site/src/content/posts"];

const DATA_PREFIX: &str = "site/src/data/photos/";
const IMAGES_PREFIX: &str = "site/public/photos/";

#[derive(Serialize, specta::Type, Clone, Copy, Debug, PartialEq, Eq)]
pub enum ChangeKind {
    Added,
    Modified,
    Deleted,
}

#[derive(Serialize, specta::Type, Clone, Debug, PartialEq, Eq)]
pub struct Change {
    pub path: String,
    pub kind: ChangeKind,
}

pub(crate) fn git(repo: &Path, args: &[&str]) -> Result<Vec<u8>, String> {
    let mut cmd = Command::new("git");
    cmd.arg("-C").arg(repo).args(args).env("GIT_OPTIONAL_LOCKS", "0").env("GIT_TERMINAL_PROMPT", "0");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    let out = cmd.output().map_err(|e| trf!("無法執行 git：{e}", "Can't run git: {e}"))?;
    if out.status.success() {
        Ok(out.stdout)
    } else {
        Err(String::from_utf8_lossy(&out.stderr).trim().to_string())
    }
}

pub fn pending(repo: &Path) -> Result<Vec<Change>, String> {
    let mut args = vec!["status", "--porcelain=v1", "-z", "--untracked-files=all", "--no-renames", "--"];
    args.extend(CONTENT_PATHS);
    let out = git(repo, &args)?;
    let mut changes: Vec<Change> = out
        .split(|b| *b == 0)
        .filter(|entry| entry.len() > 3)
        .filter_map(|entry| {
            let kind = match (entry[0], entry[1]) {
                (b'A', b'D') => return None,
                (b'?' | b'A', _) => ChangeKind::Added,
                (b'D', _) | (_, b'D') => ChangeKind::Deleted,
                _ => ChangeKind::Modified,
            };
            Some(Change { path: String::from_utf8_lossy(&entry[3..]).into_owned(), kind })
        })
        .collect();
    changes.sort_by(|a, b| a.path.cmp(&b.path));
    Ok(changes)
}

pub fn unpublished_ids(changes: &[Change]) -> Vec<String> {
    let ids: BTreeSet<String> = changes
        .iter()
        .filter(|c| c.kind != ChangeKind::Deleted)
        .filter_map(|c| {
            let name = match c.path.strip_prefix(DATA_PREFIX) {
                Some(file) => file.strip_suffix(".json")?,
                None => c.path.strip_prefix(IMAGES_PREFIX)?.split('/').next()?,
            };
            PhotoId::parse(name).map(|id| id.as_str().to_string())
        })
        .collect();
    ids.into_iter().collect()
}

pub const PUBLISH_BRANCH: &str = "main";
pub const CONTENT_BRANCH: &str = "content";

#[derive(Serialize, specta::Type, Clone, Debug, PartialEq, Eq)]
#[serde(tag = "kind")]
pub enum Remote {
    NotPushed,
    Pushed { sha: String },
    Merged { sha: String },
}

#[derive(Serialize, specta::Type, Clone, Debug, PartialEq, Eq)]
pub struct PublishState {
    pub branch: String,
    pub changes: Vec<Change>,
    pub outside: Vec<String>,
    pub unpushed: Vec<String>,
    pub remote: Remote,
}

fn text(repo: &Path, args: &[&str]) -> Result<String, String> {
    git(repo, args).map(|out| String::from_utf8_lossy(&out).trim().to_string())
}

fn branch(repo: &Path) -> Result<String, String> {
    text(repo, &["rev-parse", "--abbrev-ref", "HEAD"])
}

fn on_main(repo: &Path) -> Result<(), String> {
    let current = branch(repo)?;
    if current == PUBLISH_BRANCH {
        return Ok(());
    }
    Err(trf!(
        "目前在 {current} 分支，切回 main 才能發布",
        "You're on branch {current}; switch back to main to publish"
    ))
}

fn remote_ref(repo: &Path, branch: &str) -> Option<String> {
    let name = format!("refs/remotes/origin/{branch}");
    git(repo, &["rev-parse", "--verify", "-q", &name]).ok().map(|_| name)
}

fn contains(repo: &Path, ancestor: &str, descendant: &str) -> bool {
    git(repo, &["merge-base", "--is-ancestor", ancestor, descendant]).is_ok()
}

fn is_content(path: &str) -> bool {
    CONTENT_PATHS.iter().any(|dir| path.strip_prefix(dir).is_some_and(|rest| rest.starts_with('/')))
}

fn outside(repo: &Path) -> Result<Vec<String>, String> {
    let out = git(repo, &["status", "--porcelain=v1", "-z", "--untracked-files=all", "--no-renames"])?;
    let mut paths: Vec<String> = out
        .split(|b| *b == 0)
        .filter(|entry| entry.len() > 3)
        .map(|entry| String::from_utf8_lossy(&entry[3..]).into_owned())
        .filter(|path| !is_content(path))
        .collect();
    paths.sort();
    Ok(paths)
}

pub fn remote(repo: &Path) -> Result<Remote, String> {
    let head = text(repo, &["rev-parse", "HEAD"])?;
    let main = remote_ref(repo, PUBLISH_BRANCH);
    let content = remote_ref(repo, CONTENT_BRANCH);
    Ok(if main.as_deref().is_some_and(|m| contains(repo, &head, m)) {
        Remote::Merged { sha: head }
    } else if content.as_deref().is_some_and(|c| contains(repo, &head, c)) {
        Remote::Pushed { sha: head }
    } else {
        Remote::NotPushed
    })
}

pub fn contains_commit(repo: &Path, ancestor: &str, descendant: &str) -> bool {
    contains(repo, ancestor, descendant)
}

pub fn fetch(repo: &Path) -> Result<(), String> {
    git(repo, &["fetch", "-q", "origin"]).map(|_| ())
}

pub fn state(repo: &Path) -> Result<PublishState, String> {
    let main = remote_ref(repo, PUBLISH_BRANCH);
    let content = remote_ref(repo, CONTENT_BRANCH);
    let known: Vec<&str> = [main.as_deref(), content.as_deref()].into_iter().flatten().collect();
    let unpushed = if known.is_empty() {
        Vec::new()
    } else {
        let mut args = vec!["log", "--format=%s", "HEAD", "--not"];
        args.extend(&known);
        text(repo, &args)?.lines().map(str::to_string).collect()
    };
    Ok(PublishState { branch: branch(repo)?, changes: pending(repo)?, outside: outside(repo)?, unpushed, remote: remote(repo)? })
}

fn present_content_paths(repo: &Path) -> Result<Vec<&'static str>, String> {
    let mut present = Vec::new();
    for path in CONTENT_PATHS {
        if repo.join(path).exists() || !git(repo, &["ls-files", "--", path])?.is_empty() {
            present.push(path);
        }
    }
    Ok(present)
}

pub fn commit(repo: &Path, message: &str) -> Result<String, String> {
    on_main(repo)?;
    if pending(repo)?.is_empty() {
        return Err(tr!("沒有要發布的改動", "Nothing to publish").into());
    }
    let mut add = vec!["add", "-A", "--"];
    add.extend(present_content_paths(repo)?);
    git(repo, &add)?;
    let mut staged = Vec::new();
    for path in CONTENT_PATHS {
        if !git(repo, &["diff", "--cached", "--name-only", "--", path])?.is_empty() {
            staged.push(path);
        }
    }
    let mut commit = vec!["commit", "-q", "-m", message, "--only", "--"];
    commit.extend(&staged);
    git(repo, &commit)?;
    text(repo, &["rev-parse", "HEAD"])
}

pub fn push(repo: &Path) -> Result<(), String> {
    on_main(repo)?;
    let refspec = format!("{PUBLISH_BRANCH}:{CONTENT_BRANCH}");
    git(repo, &["push", "origin", &refspec])?;
    git(repo, &["fetch", "-q", "origin", CONTENT_BRANCH]).map(|_| ())
}

pub fn sync_main(repo: &Path) -> Result<(), String> {
    on_main(repo)?;
    fetch(repo)?;
    let Some(main) = remote_ref(repo, PUBLISH_BRANCH) else { return Ok(()) };
    git(repo, &["merge", "-q", "--ff-only", &main]).map(|_| ())
}
