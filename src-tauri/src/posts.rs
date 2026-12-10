use std::collections::BTreeSet;
use std::fs;
use std::io;
use std::path::PathBuf;

use serde::Serialize;
use sha2::{Digest, Sha256};

use crate::photo::store::{RepoPaths, one_writer};

pub(crate) const TMP_PREFIX: &str = ".tmp-";
pub(crate) const TMP_SUFFIX: &str = ".part";
const POSTS_IN_REPO: &str = "site/src/content/posts/";
const PUBLISHED_REF: &str = "refs/remotes/origin/main";

pub struct PostName(String);

impl PostName {
    pub fn parse(s: &str) -> Option<Self> {
        let ok = !s.is_empty() && !s.starts_with('.') && !s.contains(['/', '\\', '\0']);
        ok.then(|| Self(s.to_string()))
    }
}

pub struct PostSlug(String);

impl PostSlug {
    pub fn parse(s: &str) -> Option<Self> {
        let ok = !s.is_empty() && s.split('-').all(|word| !word.is_empty() && word.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit()));
        ok.then(|| Self(s.to_string()))
    }
}

#[derive(Serialize, specta::Type, Clone, Debug, PartialEq, Eq)]
pub struct PostFile {
    pub name: String,
    pub text: String,
    pub version: String,
    pub published: bool,
}

#[derive(Serialize, specta::Type, Clone, Debug, PartialEq, Eq)]
pub struct Posts {
    pub posts: Vec<PostFile>,
    pub unreadable: Vec<String>,
}

#[derive(Serialize, specta::Type, Clone, Debug, PartialEq, Eq)]
#[serde(tag = "kind")]
pub enum PostError {
    Conflict { text: String, version: String },
    Exists,
    Locked,
    Invalid,
    NotFound,
    Failed { message: String },
}

impl From<io::Error> for PostError {
    fn from(e: io::Error) -> Self {
        if e.kind() == io::ErrorKind::NotFound {
            return Self::NotFound;
        }
        Self::Failed { message: trf!("讀寫文章失敗：{e}", "Post file error: {e}") }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SaveStep {
    Written,
}

pub fn version_of(bytes: &[u8]) -> String {
    Sha256::digest(bytes).iter().map(|b| format!("{b:02x}")).collect()
}

fn file(paths: &RepoPaths, name: &str) -> PathBuf {
    paths.posts_dir().join(format!("{name}.md"))
}

fn staged(paths: &RepoPaths, name: &str) -> PathBuf {
    paths.posts_dir().join(format!("{TMP_PREFIX}{name}{TMP_SUFFIX}"))
}

fn published_names(paths: &RepoPaths) -> Result<BTreeSet<String>, PostError> {
    let root = paths.root();
    if crate::publish::git(root, &["rev-parse", "--verify", "-q", PUBLISHED_REF]).is_err() {
        return Ok(BTreeSet::new());
    }
    let out = crate::publish::git(root, &["ls-tree", "-z", "--name-only", "--full-name", PUBLISHED_REF, "--", POSTS_IN_REPO])
        .map_err(|message| PostError::Failed { message })?;
    Ok(out
        .split(|b| *b == 0)
        .filter_map(|path| String::from_utf8_lossy(path).strip_prefix(POSTS_IN_REPO)?.strip_suffix(".md").map(str::to_string))
        .collect())
}

pub fn list(paths: &RepoPaths) -> Result<Posts, PostError> {
    let entries = match fs::read_dir(paths.posts_dir()) {
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(Posts { posts: Vec::new(), unreadable: Vec::new() }),
        other => other?,
    };
    let mut found = Vec::new();
    for entry in entries {
        let entry = entry?;
        let file_name = entry.file_name().to_string_lossy().into_owned();
        let Some(name) = file_name.strip_suffix(".md").and_then(PostName::parse) else { continue };
        if entry.file_type()?.is_file() {
            found.push((file_name, name));
        }
    }
    let published = if found.is_empty() { BTreeSet::new() } else { published_names(paths)? };
    let mut posts = Vec::new();
    let mut unreadable = Vec::new();
    for (file_name, PostName(name)) in found {
        let bytes = fs::read(paths.posts_dir().join(&file_name))?;
        let version = version_of(&bytes);
        match String::from_utf8(bytes) {
            Ok(text) => posts.push(PostFile { published: published.contains(&name), name, text, version }),
            Err(_) => unreadable.push(file_name),
        }
    }
    posts.sort_by(|a, b| a.name.cmp(&b.name));
    unreadable.sort();
    Ok(Posts { posts, unreadable })
}

fn write_through(paths: &RepoPaths, name: &str, text: &str, hook: &mut impl FnMut(SaveStep) -> io::Result<()>) -> Result<(), PostError> {
    let tmp = staged(paths, name);
    let written = fs::write(&tmp, text).and_then(|()| hook(SaveStep::Written)).and_then(|()| fs::rename(&tmp, file(paths, name)));
    if let Err(e) = written {
        if let Err(cleanup) = fs::remove_file(&tmp)
            && cleanup.kind() != io::ErrorKind::NotFound
        {
            log::warn!("{}: {cleanup}", tmp.display());
        }
        return Err(PostError::Failed { message: trf!("寫入文章失敗：{e}", "Couldn't write the post: {e}") });
    }
    Ok(())
}

fn ensure_unchanged(paths: &RepoPaths, name: &str, base: &str) -> Result<(), PostError> {
    let bytes = fs::read(file(paths, name))?;
    let version = version_of(&bytes);
    if version == base {
        return Ok(());
    }
    Err(PostError::Conflict { text: String::from_utf8_lossy(&bytes).into_owned(), version })
}

pub fn create(paths: &RepoPaths, slug: &str, text: &str) -> Result<String, PostError> {
    let PostSlug(name) = PostSlug::parse(slug).ok_or(PostError::Invalid)?;
    let _writing = one_writer();
    fs::create_dir_all(paths.posts_dir())?;
    if file(paths, &name).exists() {
        return Err(PostError::Exists);
    }
    write_through(paths, &name, text, &mut |_| Ok(()))?;
    Ok(version_of(text.as_bytes()))
}

pub fn save(paths: &RepoPaths, name: &str, text: &str, base: &str) -> Result<String, PostError> {
    save_with(paths, name, text, base, &mut |_| Ok(()))
}

pub(crate) fn save_with(
    paths: &RepoPaths,
    name: &str,
    text: &str,
    base: &str,
    hook: &mut impl FnMut(SaveStep) -> io::Result<()>,
) -> Result<String, PostError> {
    let PostName(name) = PostName::parse(name).ok_or(PostError::Invalid)?;
    let _writing = one_writer();
    ensure_unchanged(paths, &name, base)?;
    write_through(paths, &name, text, hook)?;
    Ok(version_of(text.as_bytes()))
}

pub fn rename(paths: &RepoPaths, from: &str, to: &str, base: &str) -> Result<(), PostError> {
    let PostName(from) = PostName::parse(from).ok_or(PostError::Invalid)?;
    let PostSlug(to) = PostSlug::parse(to).ok_or(PostError::Invalid)?;
    let _writing = one_writer();
    if !file(paths, &from).is_file() {
        return Err(PostError::NotFound);
    }
    if published_names(paths)?.contains(&from) {
        return Err(PostError::Locked);
    }
    if from == to {
        return ensure_unchanged(paths, &from, base);
    }
    if file(paths, &to).exists() {
        return Err(PostError::Exists);
    }
    ensure_unchanged(paths, &from, base)?;
    Ok(fs::rename(file(paths, &from), file(paths, &to))?)
}

pub fn delete(paths: &RepoPaths, name: &str) -> Result<(), PostError> {
    let PostName(name) = PostName::parse(name).ok_or(PostError::Invalid)?;
    let _writing = one_writer();
    Ok(fs::remove_file(file(paths, &name))?)
}
