use std::collections::BTreeSet;
use std::path::Path;
use std::process::Command;

use serde::Serialize;

use crate::photo::store::PhotoId;

pub const CONTENT_PATHS: [&str; 4] =
    ["site/src/data/photos", "site/public/photos", "site/src/content/posts", "site/src/data/series.json"];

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
        return Ok(out.stdout);
    }
    let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
    if !stderr.is_empty() {
        return Err(stderr);
    }
    let sub = args.first().copied().unwrap_or("");
    let code = out.status.code().map_or_else(|| "?".to_string(), |c| c.to_string());
    Err(trf!("git {sub} 失敗（exit {code}）", "git {sub} failed (exit {code})"))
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
    pub blocked: Vec<String>,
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

pub(crate) fn is_content(path: &str) -> bool {
    CONTENT_PATHS.iter().any(|content| path.strip_prefix(content).is_some_and(|rest| rest.is_empty() || rest.starts_with('/')))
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

struct LocalCommit {
    subject: String,
    content_only: bool,
}

fn touches_only_content(repo: &Path, sha: &str) -> Result<bool, String> {
    let out = git(repo, &["diff-tree", "--no-commit-id", "--name-only", "-r", "-z", "--root", "-m", "--first-parent", sha])?;
    Ok(out.split(|b| *b == 0).filter(|p| !p.is_empty()).all(|p| is_content(&String::from_utf8_lossy(p))))
}

fn local_commits(repo: &Path) -> Result<Vec<LocalCommit>, String> {
    let known: Vec<String> =
        [remote_ref(repo, PUBLISH_BRANCH), remote_ref(repo, CONTENT_BRANCH)].into_iter().flatten().collect();
    if known.is_empty() {
        return Ok(Vec::new());
    }
    let mut args = vec!["log", "--format=%H %s", "HEAD", "--not"];
    args.extend(known.iter().map(String::as_str));
    text(repo, &args)?
        .lines()
        .map(|line| {
            let (sha, subject) = line.split_once(' ').unwrap_or((line, ""));
            Ok(LocalCommit { subject: subject.to_string(), content_only: touches_only_content(repo, sha)? })
        })
        .collect()
}

fn split_local(commits: Vec<LocalCommit>) -> (Vec<String>, Vec<String>) {
    let (content, other): (Vec<_>, Vec<_>) = commits.into_iter().partition(|c| c.content_only);
    (content.into_iter().map(|c| c.subject).collect(), other.into_iter().map(|c| c.subject).collect())
}

fn refuse_blocked(repo: &Path) -> Result<(), String> {
    let (_, blocked) = split_local(local_commits(repo)?);
    if blocked.is_empty() {
        return Ok(());
    }
    let n = blocked.len();
    let list = blocked.join(", ");
    Err(trf!(
        "本機 main 有 {n} 個不只動照片和文章的 commit 還沒進 GitHub（{list}）。發布會把它們一起推出去並自動合併，所以先擋下：把它們移到別的分支、用 PR 合進 main 後再發布",
        "Local main has {n} commit(s) that change more than photos and posts and aren't on GitHub yet ({list}). Publishing would push and auto-merge them too, so it's blocked: move them to another branch and merge them through a PR, then publish",
    ))
}

pub fn state(repo: &Path) -> Result<PublishState, String> {
    let (unpushed, blocked) = split_local(local_commits(repo)?);
    Ok(PublishState { branch: branch(repo)?, changes: pending(repo)?, outside: outside(repo)?, unpushed, blocked, remote: remote(repo)? })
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

fn commit_staged_content(repo: &Path, message: &str) -> Result<Vec<u8>, String> {
    let mut staged = Vec::new();
    for path in CONTENT_PATHS {
        if !git(repo, &["diff", "--cached", "--name-only", "--", path])?.is_empty() {
            staged.push(path);
        }
    }
    let mut commit = vec!["commit", "-q", "-m", message, "--only", "--"];
    commit.extend(&staged);
    git(repo, &commit)
}

fn refuse_mid_operation(repo: &Path) -> Result<(), String> {
    for marker in ["MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "rebase-merge", "rebase-apply"] {
        let path = text(repo, &["rev-parse", "--path-format=absolute", "--git-path", marker])?;
        if Path::new(&path).exists() {
            return Err(trf!(
                "git 正在進行 merge／rebase 等操作（{marker}），完成或取消後才能發布",
                "Git is in the middle of a merge, rebase or similar ({marker}); finish or abort it before publishing",
            ));
        }
    }
    Ok(())
}

pub fn commit(repo: &Path, message: &str) -> Result<String, String> {
    on_main(repo)?;
    refuse_mid_operation(repo)?;
    refuse_blocked(repo)?;
    if pending(repo)?.is_empty() {
        return Err(tr!("沒有要發布的改動", "Nothing to publish").into());
    }
    let index = text(repo, &["write-tree"])?;
    let mut add = vec!["add", "-A", "--"];
    add.extend(present_content_paths(repo)?);
    if let Err(e) = git(repo, &add).and_then(|_| commit_staged_content(repo, message)) {
        let _ = git(repo, &["read-tree", &index]);
        return Err(e);
    }
    text(repo, &["rev-parse", "HEAD"])
}

pub fn push(repo: &Path) -> Result<(), String> {
    on_main(repo)?;
    git(repo, &["fetch", "-q", "--prune", "origin"])?;
    refuse_blocked(repo)?;
    let refspec = format!("{PUBLISH_BRANCH}:{CONTENT_BRANCH}");
    let mut args = vec!["push".to_string(), "origin".to_string(), refspec];
    if let Some(content) = remote_ref(repo, CONTENT_BRANCH) {
        let theirs = text(repo, &["rev-parse", &content])?;
        if !contains(repo, &theirs, "HEAD") {
            let merged = remote_ref(repo, PUBLISH_BRANCH).is_some_and(|m| contains(repo, &theirs, &m));
            if !merged {
                return Err(tr!(
                    "GitHub 上有另一台電腦的發布還沒合併進 main。等它合併（或到 GitHub 處理那個 PR）後再按「只重試 push」",
                    "Another computer's publish is still waiting to be merged into main on GitHub. Wait for it to merge (or handle that PR on GitHub), then press “Retry push only”"
                )
                .into());
            }
            args.insert(1, format!("--force-with-lease={CONTENT_BRANCH}:{theirs}"));
        }
    }
    let args: Vec<&str> = args.iter().map(String::as_str).collect();
    git(repo, &args)?;
    git(repo, &["fetch", "-q", "origin", CONTENT_BRANCH]).map(|_| ())
}

pub fn sync_main(repo: &Path) -> Result<(), String> {
    on_main(repo)?;
    fetch(repo)?;
    let Some(main) = remote_ref(repo, PUBLISH_BRANCH) else { return Ok(()) };
    git(repo, &["merge", "-q", "--ff-only", &main]).map(|_| ())
}
