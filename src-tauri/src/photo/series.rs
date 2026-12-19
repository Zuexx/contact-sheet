use std::fs;
use std::io;
use std::path::Path;
use std::sync::MutexGuard;

use serde::{Deserialize, Serialize};

use super::record::PhotoRecord;
use super::store::{self, PhotoId, RepoPaths, StoreError, with_line_ends};

pub const UNKNOWN: &str = "unknown";
const PUBLISHED_REF: &str = "refs/remotes/origin/main";
const PUBLISHED_SERIES: &str = "refs/remotes/origin/main:site/src/data/series.json";

#[derive(Serialize, Deserialize, specta::Type, Clone, Debug, PartialEq, Eq)]
pub struct Series {
    pub slug: String,
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub cover: Option<String>,
}

#[derive(Serialize, specta::Type, Clone, Debug, PartialEq, Eq)]
#[serde(tag = "kind")]
pub enum SeriesError {
    BadSlug,
    Reserved,
    Taken,
    EmptyName,
    Locked,
    NotFound { slug: String },
    NotRender,
    NotInSeries,
    Store { message: String },
}

impl From<StoreError> for SeriesError {
    fn from(e: StoreError) -> Self {
        Self::Store { message: e.to_string() }
    }
}

impl From<io::Error> for SeriesError {
    fn from(e: io::Error) -> Self {
        StoreError::from(e).into()
    }
}

#[derive(Serialize, specta::Type, Clone, Debug, PartialEq)]
pub struct Assigned {
    pub record: PhotoRecord,
    pub series: Vec<Series>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum RenameStep {
    Added,
    PhotosMoved,
}

struct SeriesFile {
    list: Vec<Series>,
    crlf: bool,
}

impl SeriesFile {
    fn find(&self, slug: &str) -> Option<usize> {
        self.list.iter().position(|s| s.slug == slug)
    }
}

pub fn read(paths: &RepoPaths) -> Result<Vec<Series>, StoreError> {
    Ok(load(paths)?.list)
}

fn load(paths: &RepoPaths) -> Result<SeriesFile, StoreError> {
    match fs::read_to_string(paths.series_json()) {
        Ok(text) => Ok(SeriesFile { list: serde_json::from_str(&text).map_err(StoreError::SeriesJson)?, crlf: text.contains("\r\n") }),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(SeriesFile { list: Vec::new(), crlf: false }),
        Err(e) => Err(e.into()),
    }
}

fn save(paths: &RepoPaths, file: &SeriesFile) -> Result<(), StoreError> {
    let text = with_line_ends(serde_json::to_string_pretty(&file.list)? + "\n", file.crlf);
    let tmp = paths.series_tmp();
    let write = || -> io::Result<()> {
        fs::write(&tmp, &text)?;
        fs::rename(&tmp, paths.series_json())
    };
    if let Err(e) = write() {
        let _ = fs::remove_file(&tmp);
        return Err(e.into());
    }
    Ok(())
}

pub fn published(root: &Path) -> Vec<String> {
    if crate::publish::git(root, &["rev-parse", "--verify", "-q", PUBLISHED_REF]).is_err() {
        return Vec::new();
    }
    let Ok(bytes) = crate::publish::git(root, &["show", PUBLISHED_SERIES]) else { return Vec::new() };
    serde_json::from_slice::<Vec<Series>>(&bytes).map(|list| list.into_iter().map(|s| s.slug).collect()).unwrap_or_default()
}

fn new_slug(slug: &str) -> Result<&str, SeriesError> {
    let ok = !slug.is_empty()
        && slug.len() <= crate::posts::MAX_SLUG_LEN
        && slug.split('-').all(|word| !word.is_empty() && word.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit()));
    match slug {
        _ if !ok => Err(SeriesError::BadSlug),
        UNKNOWN => Err(SeriesError::Reserved),
        _ => Ok(slug),
    }
}

fn shown_name(name: &str) -> Result<String, SeriesError> {
    let name = name.trim_matches(|c: char| c.is_whitespace() || c == '\u{FEFF}');
    if name.is_empty() { Err(SeriesError::EmptyName) } else { Ok(name.to_string()) }
}

fn not_found(slug: &str) -> SeriesError {
    SeriesError::NotFound { slug: slug.to_string() }
}

pub fn create(paths: &RepoPaths, slug: &str, name: &str) -> Result<Vec<Series>, SeriesError> {
    let slug = new_slug(slug)?;
    let name = shown_name(name)?;
    let _writing = store::one_writer();
    let mut file = load(paths)?;
    if file.find(slug).is_some() {
        return Err(SeriesError::Taken);
    }
    file.list.push(Series { slug: slug.to_string(), name, cover: None });
    save(paths, &file)?;
    Ok(file.list)
}

pub fn rename(paths: &RepoPaths, slug: &str, name: &str, new: &str) -> Result<Vec<Series>, SeriesError> {
    rename_with(paths, slug, name, new, &mut |_| Ok(()))
}

pub(crate) fn rename_with(
    paths: &RepoPaths,
    slug: &str,
    name: &str,
    new: &str,
    hook: &mut impl FnMut(RenameStep) -> io::Result<()>,
) -> Result<Vec<Series>, SeriesError> {
    let name = shown_name(name)?;
    if new != slug {
        new_slug(new)?;
    }
    let writing = store::one_writer();
    let mut file = load(paths)?;
    let at = file.find(slug).ok_or_else(|| not_found(slug))?;
    if new == slug {
        file.list[at].name = name;
        save(paths, &file)?;
        return Ok(file.list);
    }
    if file.find(new).is_some() {
        return Err(SeriesError::Taken);
    }
    if published(paths.root()).iter().any(|s| s == slug) {
        return Err(SeriesError::Locked);
    }
    let moved = Series { slug: new.to_string(), name, cover: file.list[at].cover.clone() };
    file.list.insert(at + 1, moved);
    save(paths, &file)?;
    hook(RenameStep::Added)?;
    for id in photos_in(paths, slug)? {
        store::edit_while_writing(&writing, paths, &id, |record| -> Result<(), SeriesError> {
            record.series = Some(new.to_string());
            Ok(())
        })?;
    }
    hook(RenameStep::PhotosMoved)?;
    file.list.remove(at);
    save(paths, &file)?;
    Ok(file.list)
}

fn photos_in(paths: &RepoPaths, slug: &str) -> Result<Vec<PhotoId>, StoreError> {
    Ok(store::album(paths)?
        .photos
        .into_iter()
        .filter(|record| record.series.as_deref() == Some(slug))
        .filter_map(|record| PhotoId::parse(&record.id))
        .collect())
}

pub fn set_cover(paths: &RepoPaths, slug: &str, id: Option<&str>) -> Result<Vec<Series>, SeriesError> {
    let _writing = store::one_writer();
    let mut file = load(paths)?;
    let at = file.find(slug).filter(|_| slug != UNKNOWN).ok_or_else(|| not_found(slug))?;
    if let Some(id) = id {
        let id = PhotoId::checked(id)?;
        let record = store::read_record(paths, &id)?.ok_or_else(|| StoreError::NotFound(id.as_str().to_string()))?;
        if record.series.as_deref() != Some(slug) {
            return Err(SeriesError::NotInSeries);
        }
    }
    file.list[at].cover = id.map(str::to_string);
    save(paths, &file)?;
    Ok(file.list)
}

pub fn assign(paths: &RepoPaths, id: &str, series: Option<&str>) -> Result<Assigned, SeriesError> {
    let id = PhotoId::checked(id)?;
    let writing = store::one_writer();
    let mut file = load(paths)?;
    if let Some(slug) = series
        && file.find(slug).is_none()
    {
        return Err(not_found(slug));
    }
    let mut old = None;
    let record = store::edit_while_writing(&writing, paths, &id, |record| {
        if record.render.is_none() {
            return Err(SeriesError::NotRender);
        }
        old = record.series.take();
        record.series = series.map(str::to_string);
        Ok(())
    })?;
    if old.as_deref() != series
        && let Some(at) = old.as_deref().and_then(|slug| file.find(slug))
        && file.list[at].cover.as_deref() == Some(id.as_str())
    {
        file.list[at].cover = None;
        save(paths, &file)?;
    }
    Ok(Assigned { record, series: file.list })
}

pub(crate) fn drop_cover(_writing: &MutexGuard<'static, ()>, paths: &RepoPaths, id: &PhotoId) -> Result<(), StoreError> {
    let mut file = load(paths)?;
    let mut changed = false;
    for series in &mut file.list {
        if series.cover.as_deref() == Some(id.as_str()) {
            series.cover = None;
            changed = true;
        }
    }
    if changed {
        save(paths, &file)?;
    }
    Ok(())
}
