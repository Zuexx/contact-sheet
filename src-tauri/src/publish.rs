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
    cmd.arg("-C").arg(repo).args(args).env("GIT_OPTIONAL_LOCKS", "0");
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
