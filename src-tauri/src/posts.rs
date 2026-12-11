use std::collections::BTreeSet;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use serde::Serialize;
use sha2::{Digest, Sha256};

use crate::photo::store::{RepoPaths, one_writer};

pub(crate) const TMP_PREFIX: &str = ".tmp-";
pub(crate) const TMP_SUFFIX: &str = ".part";
const POSTS_IN_REPO: &str = "site/src/content/posts/";
const PUBLISHED_REF: &str = "refs/remotes/origin/main";
pub const MAX_SLUG_LEN: usize = 200;

pub struct PostName(String);

impl PostName {
    pub fn parse(s: &str) -> Option<Self> {
        let ok = !s.is_empty() && !s.starts_with('.') && !s.contains(['/', '\\', '\0', ':']) && !is_windows_device(s);
        ok.then(|| Self(s.to_string()))
    }
}

fn is_windows_device(name: &str) -> bool {
    let stem = name.split('.').next().unwrap_or_default().trim_end().to_ascii_lowercase();
    let numbered = |prefix: &str| stem.strip_prefix(prefix).is_some_and(|n| matches!(n.as_bytes(), [b'1'..=b'9']));
    matches!(stem.as_str(), "con" | "prn" | "aux" | "nul") || numbered("com") || numbered("lpt")
}

fn nfc(name: &str) -> String {
    icu_normalizer::ComposingNormalizerBorrowed::new_nfc().normalize(name).into_owned()
}

pub struct PostSlug(String);

impl PostSlug {
    pub fn parse(s: &str) -> Option<Self> {
        let ok = !s.is_empty() && s.len() <= MAX_SLUG_LEN && s.split('-').all(|word| !word.is_empty() && word.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit()));
        ok.then(|| Self(s.to_string()))
    }
}

#[derive(Serialize, specta::Type, Clone, Debug, PartialEq, Eq)]
pub struct PostFile {
    pub name: String,
    pub text: String,
    pub version: String,
    pub published: bool,
    pub encoding: Option<String>,
}

#[derive(Serialize, specta::Type, Clone, Debug, PartialEq, Eq)]
pub struct Posts {
    pub posts: Vec<PostFile>,
    pub nested: Vec<PostFile>,
    pub unreadable: Vec<String>,
}

#[derive(Serialize, specta::Type, Clone, Debug, PartialEq, Eq)]
#[serde(tag = "kind")]
pub enum PostError {
    Conflict { text: String, version: String },
    Unreadable,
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

pub(crate) fn decode(bytes: &[u8]) -> Option<(String, Option<&'static str>)> {
    if let Ok(text) = std::str::from_utf8(bytes) {
        return Some((text.to_string(), None));
    }
    let encoding = match encoding_rs::Encoding::for_bom(bytes) {
        Some((with_bom, _)) => with_bom,
        None => {
            let mut detector = chardetng::EncodingDetector::new(chardetng::Iso2022JpDetection::Deny);
            detector.feed(bytes, true);
            detector.guess(Some(b"tw"), chardetng::Utf8Detection::Deny)
        }
    };
    let (text, _, had_errors) = encoding.decode(bytes);
    (!had_errors).then(|| (text.into_owned(), Some(encoding.name())))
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
        .filter_map(|path| String::from_utf8_lossy(path).strip_prefix(POSTS_IN_REPO)?.strip_suffix(".md").map(nfc))
        .collect())
}

fn nested_markdown(dir: &Path, prefix: &str, found: &mut Vec<(String, String)>) -> io::Result<()> {
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let file_name = entry.file_name().to_string_lossy().into_owned();
        if file_name.starts_with('.') {
            continue;
        }
        let path = format!("{prefix}{file_name}");
        let kind = entry.file_type()?;
        if kind.is_dir() {
            nested_markdown(&entry.path(), &format!("{path}/"), found)?;
        } else if kind.is_file()
            && let Some(name) = path.strip_suffix(".md")
        {
            found.push((path.clone(), name.to_string()));
        }
    }
    Ok(())
}

pub fn list(paths: &RepoPaths) -> Result<Posts, PostError> {
    let entries = match fs::read_dir(paths.posts_dir()) {
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(Posts { posts: Vec::new(), nested: Vec::new(), unreadable: Vec::new() }),
        other => other?,
    };
    let mut found = Vec::new();
    let mut nested_found = Vec::new();
    for entry in entries {
        let entry = entry?;
        let file_name = entry.file_name().to_string_lossy().into_owned();
        let kind = entry.file_type()?;
        if kind.is_dir() && !file_name.starts_with('.') {
            nested_markdown(&entry.path(), &format!("{file_name}/"), &mut nested_found)?;
            continue;
        }
        let Some(name) = file_name.strip_suffix(".md").and_then(PostName::parse) else { continue };
        if kind.is_file() {
            found.push((file_name, name.0));
        }
    }
    let published = if found.is_empty() { BTreeSet::new() } else { published_names(paths)? };
    let mut unreadable = Vec::new();
    let mut posts = read_all(paths, found, &published, &mut unreadable);
    let mut nested = read_all(paths, nested_found, &BTreeSet::new(), &mut unreadable);
    posts.sort_by(|a, b| a.name.cmp(&b.name));
    nested.sort_by(|a, b| a.name.cmp(&b.name));
    unreadable.sort();
    Ok(Posts { posts, nested, unreadable })
}

fn read_all(paths: &RepoPaths, found: Vec<(String, String)>, published: &BTreeSet<String>, unreadable: &mut Vec<String>) -> Vec<PostFile> {
    let mut posts = Vec::new();
    for (file_name, name) in found {
        let bytes = match fs::read(paths.posts_dir().join(&file_name)) {
            Ok(bytes) => bytes,
            Err(e) if e.kind() == io::ErrorKind::NotFound => continue,
            Err(e) => {
                log::warn!("{file_name}: {e}");
                unreadable.push(file_name);
                continue;
            }
        };
        let version = version_of(&bytes);
        match decode(&bytes) {
            Some((text, encoding)) => {
                posts.push(PostFile { published: published.contains(&nfc(&name)), name, text, version, encoding: encoding.map(str::to_string) });
            }
            None => unreadable.push(file_name),
        }
    }
    posts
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
    let (text, _) = decode(&bytes).ok_or(PostError::Unreadable)?;
    Err(PostError::Conflict { text, version })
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
    if published_names(paths)?.contains(&nfc(&from)) {
        return Err(PostError::Locked);
    }
    if from == to {
        return ensure_unchanged(paths, &from, base);
    }
    if file(paths, &to).exists() && !only_case_differs(paths, &from, &to)? {
        return Err(PostError::Exists);
    }
    ensure_unchanged(paths, &from, base)?;
    Ok(fs::rename(file(paths, &from), file(paths, &to))?)
}

fn only_case_differs(paths: &RepoPaths, from: &str, to: &str) -> Result<bool, PostError> {
    if !from.eq_ignore_ascii_case(to) {
        return Ok(false);
    }
    let exact = format!("{to}.md");
    for entry in fs::read_dir(paths.posts_dir())? {
        if entry?.file_name() == exact.as_str() {
            return Ok(false);
        }
    }
    Ok(true)
}

pub fn delete(paths: &RepoPaths, name: &str) -> Result<(), PostError> {
    let PostName(name) = PostName::parse(name).ok_or(PostError::Invalid)?;
    let _writing = one_writer();
    Ok(fs::remove_file(file(paths, &name))?)
}
