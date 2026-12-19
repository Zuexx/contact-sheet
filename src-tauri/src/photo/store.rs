use std::collections::{BTreeSet, HashMap};
use std::fmt;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};
use std::time::SystemTime;

use serde::Deserialize;

use super::process::{Processed, webp_has_metadata};
use super::record::{Focus, Origin, PhotoRecord};

const TMP: &str = ".tmp-";
const TMP_OLD: &str = ".tmp-old-";
const TMP_EDIT: &str = ".tmp-edit-";

static WRITES: Mutex<()> = Mutex::new(());

pub(crate) fn one_writer() -> MutexGuard<'static, ()> {
    WRITES.lock().unwrap_or_else(std::sync::PoisonError::into_inner)
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct RepoPaths {
    root: PathBuf,
}

impl RepoPaths {
    pub(crate) fn new(root: PathBuf) -> Self {
        Self { root }
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    pub fn data_dir(&self) -> PathBuf {
        self.root.join("site/src/data/photos")
    }

    pub fn images_dir(&self) -> PathBuf {
        self.root.join("site/public/photos")
    }

    pub fn posts_dir(&self) -> PathBuf {
        self.root.join("site/src/content/posts")
    }

    pub fn cameras_json(&self) -> PathBuf {
        self.root.join("site/src/data/cameras.json")
    }

    pub fn series_json(&self) -> PathBuf {
        self.root.join("site/src/data/series.json")
    }

    pub(crate) fn series_tmp(&self) -> PathBuf {
        self.root.join("site/src/data/.tmp-series.json")
    }

    pub(crate) fn series_move(&self) -> PathBuf {
        self.root.join("site/src/data/.tmp-series-rename.json")
    }

    fn json(&self, id: &PhotoId) -> PathBuf {
        self.data_dir().join(format!("{}.json", id.0))
    }

    fn staged_json(&self, id: &PhotoId) -> PathBuf {
        self.data_dir().join(format!("{TMP}{}.json", id.0))
    }

    fn edit_json(&self, id: &PhotoId) -> PathBuf {
        self.data_dir().join(format!("{TMP_EDIT}{}.json", id.0))
    }

    fn image_dir(&self, id: &PhotoId) -> PathBuf {
        self.images_dir().join(&id.0)
    }

    fn tmp_dir(&self, id: &PhotoId) -> PathBuf {
        self.images_dir().join(format!("{TMP}{}", id.0))
    }

    fn old_dir(&self, id: &PhotoId) -> PathBuf {
        self.images_dir().join(format!("{TMP_OLD}{}", id.0))
    }
}

#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct PhotoId(String);

impl PhotoId {
    pub fn parse(s: &str) -> Option<Self> {
        uuid::Uuid::try_parse(s).ok().map(|u| u.hyphenated().to_string()).filter(|canonical| canonical == s).map(Self)
    }

    pub fn random() -> Self {
        Self(uuid::Uuid::new_v4().hyphenated().to_string())
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }

    pub(crate) fn checked(s: &str) -> Result<Self, StoreError> {
        Self::parse(s).ok_or_else(|| StoreError::BadId(s.to_string()))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize, specta::Type)]
pub enum Write {
    New,
    Replace,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Step {
    ImagesWritten,
    Verified,
    JsonStaged,
    Swapped,
    Committed,
}

#[derive(Debug)]
pub enum StoreError {
    BadId(String),
    Exists(String),
    NotFound(String),
    BadFocus { x: u8, y: u8 },
    Metadata(u32),
    NoSeries(String),
    Io(io::Error),
    Json(serde_json::Error),
    SeriesJson(serde_json::Error),
}

impl fmt::Display for StoreError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let text = match self {
            Self::BadId(id) => trf!("照片 id 格式不對：{id}", "Invalid photo id: {id}"),
            Self::Exists(id) => trf!("照片已經存在：{id}", "Photo already exists: {id}"),
            Self::NotFound(id) => trf!("找不到照片：{id}", "Photo not found: {id}"),
            Self::BadFocus { x, y } => trf!("焦點要在照片裡（0–100%）：{x}%, {y}%", "Focus must be inside the photo (0–100%): {x}%, {y}%"),
            Self::Metadata(size) => {
                trf!("{size} px 的輸出檔帶有 metadata，已取消", "The {size} px output still has metadata; cancelled")
            }
            Self::NoSeries(slug) => trf!("找不到主題：{slug}", "Series not found: {slug}"),
            Self::Io(e) => trf!("讀寫檔案失敗：{e}", "File error: {e}"),
            Self::Json(e) => trf!("照片 JSON 格式不對：{e}", "Invalid photo JSON: {e}"),
            Self::SeriesJson(e) => trf!("site/src/data/series.json 格式不對：{e}", "Invalid site/src/data/series.json: {e}"),
        };
        f.write_str(&text)
    }
}

impl From<io::Error> for StoreError {
    fn from(e: io::Error) -> Self {
        Self::Io(e)
    }
}

impl From<serde_json::Error> for StoreError {
    fn from(e: serde_json::Error) -> Self {
        Self::Json(e)
    }
}

pub fn commit_photo(paths: &RepoPaths, p: Processed, mode: Write, series: Option<&str>) -> Result<PhotoRecord, StoreError> {
    commit_photo_with(paths, p, mode, series, &mut |_| Ok(()))
}

pub(crate) fn commit_photo_with(
    paths: &RepoPaths,
    p: Processed,
    mode: Write,
    series: Option<&str>,
    hook: &mut impl FnMut(Step) -> io::Result<()>,
) -> Result<PhotoRecord, StoreError> {
    let id = PhotoId::checked(&p.record.id)?;
    let writing = one_writer();
    let series = series.filter(|_| p.record.render.is_some());
    if let Some(slug) = series
        && !super::series::read(paths)?.iter().any(|s| s.slug == slug)
    {
        return Err(StoreError::NoSeries(slug.to_string()));
    }
    recover(paths, &id)?;
    let exists = paths.json(&id).exists() || paths.image_dir(&id).exists();
    let mut record = p.record;
    match mode {
        Write::New if exists => return Err(StoreError::Exists(id.0)),
        Write::New => {}
        Write::Replace => {
            if let Some(old) = read_existing(paths, &id)? {
                record.title = old.title;
                record.caption = old.caption;
                record.focus = old.focus;
                record.series = old.series;
            }
        }
    }
    let previous = record.series.clone();
    if let Some(slug) = series {
        record.series = Some(slug.to_string());
    }

    let mut swapped = false;
    let staged = stage(paths, &id, &p.images, &record, hook, &mut swapped);
    if let Err(e) = staged {
        roll_back(paths, &id, swapped);
        return Err(e);
    }

    if let Err(e) = fs::rename(paths.staged_json(&id), paths.json(&id)) {
        roll_back(paths, &id, swapped);
        return Err(e.into());
    }
    let old = paths.old_dir(&id);
    if old.exists() {
        let removed = hook(Step::Committed).and_then(|()| fs::remove_dir_all(&old));
        if let Err(e) = removed {
            log::warn!("{}: {e}", old.display());
        }
    }
    if previous.is_some()
        && previous != record.series
        && let Err(e) = super::series::drop_cover(&writing, paths, &id)
    {
        log::warn!("{}: {e}", paths.series_json().display());
    }
    Ok(record)
}

fn stage(
    paths: &RepoPaths,
    id: &PhotoId,
    images: &[(u32, Vec<u8>)],
    record: &PhotoRecord,
    hook: &mut impl FnMut(Step) -> io::Result<()>,
    swapped: &mut bool,
) -> Result<(), StoreError> {
    let tmp = paths.tmp_dir(id);
    fs::create_dir_all(&tmp)?;
    for (size, bytes) in images {
        fs::write(tmp.join(format!("{size}.webp")), bytes)?;
    }
    hook(Step::ImagesWritten)?;

    for (size, _) in images {
        if webp_has_metadata(&fs::read(tmp.join(format!("{size}.webp")))?) {
            return Err(StoreError::Metadata(*size));
        }
    }
    hook(Step::Verified)?;

    fs::write(paths.staged_json(id), to_json(record, false)?)?;
    hook(Step::JsonStaged)?;

    let current = paths.image_dir(id);
    if current.exists() {
        fs::rename(&current, paths.old_dir(id))?;
    }
    *swapped = true;
    fs::rename(&tmp, &current)?;
    hook(Step::Swapped)?;
    Ok(())
}

fn roll_back(paths: &RepoPaths, id: &PhotoId, swapped: bool) {
    if swapped && let Err(e) = undo_swap(paths, id) {
        log::error!("{}: {e}", paths.image_dir(id).display());
        return;
    }
    if let Err(e) = remove_dir_if_exists(&paths.tmp_dir(id)).and_then(|()| remove_file_if_exists(&paths.staged_json(id))) {
        log::error!("{}: {e}", paths.tmp_dir(id).display());
    }
}

fn undo_swap(paths: &RepoPaths, id: &PhotoId) -> io::Result<()> {
    let old = paths.old_dir(id);
    let current = paths.image_dir(id);
    if old.exists() {
        remove_dir_if_exists(&current)?;
        fs::rename(&old, &current)
    } else if paths.tmp_dir(id).exists() {
        Ok(())
    } else {
        remove_dir_if_exists(&current)
    }
}

fn recover(paths: &RepoPaths, id: &PhotoId) -> io::Result<bool> {
    let staged = paths.staged_json(id);
    let old = paths.old_dir(id);
    let tmp = paths.tmp_dir(id);
    let edit = paths.edit_json(id);
    let unfinished = [&staged, &old, &tmp, &edit].iter().any(|p| p.exists());
    if !unfinished {
        return Ok(false);
    }
    if staged.exists() {
        undo_swap(paths, id)?;
    } else if old.exists() {
        if paths.image_dir(id).exists() {
            fs::remove_dir_all(&old)?;
        } else {
            fs::rename(&old, paths.image_dir(id))?;
        }
    }
    remove_dir_if_exists(&tmp)?;
    remove_file_if_exists(&edit)?;
    remove_file_if_exists(&staged)?;
    Ok(true)
}

pub fn clean_leftovers(paths: &RepoPaths) -> io::Result<u32> {
    let writing = one_writer();
    let mut ids = BTreeSet::new();
    for (dir, suffix) in [(paths.data_dir(), ".json"), (paths.images_dir(), "")] {
        for name in names_in(&dir)? {
            let Some(rest) = name.strip_prefix(TMP) else { continue };
            let rest = rest.strip_prefix("old-").or_else(|| rest.strip_prefix("edit-")).unwrap_or(rest);
            match rest.strip_suffix(suffix).and_then(PhotoId::parse) {
                Some(id) => {
                    ids.insert(id);
                }
                None => log::warn!("leaving unknown {}", dir.join(&name).display()),
            }
        }
    }
    let mut cleaned = 0;
    for id in ids {
        if recover(paths, &id)? {
            cleaned += 1;
        }
    }
    for name in names_in(&paths.posts_dir())? {
        if name.starts_with(crate::posts::TMP_PREFIX) && name.ends_with(crate::posts::TMP_SUFFIX) {
            remove_file_if_exists(&paths.posts_dir().join(name))?;
            cleaned += 1;
        }
    }
    if paths.series_tmp().exists() {
        remove_file_if_exists(&paths.series_tmp())?;
        cleaned += 1;
    }
    match super::series::finish_rename(&writing, paths).map_err(|e| io::Error::other(e.to_string()))? {
        super::series::Finished::Nothing => {}
        super::series::Finished::Dropped | super::series::Finished::Done(_) => cleaned += 1,
    }
    Ok(cleaned)
}

pub fn update_text(paths: &RepoPaths, id: &str, title: &str, caption: &str) -> Result<PhotoRecord, StoreError> {
    edit_record(paths, id, |record| {
        record.title = title.to_string();
        record.caption = caption.to_string();
    })
}

pub fn update_focus(paths: &RepoPaths, id: &str, focus: Option<Focus>) -> Result<PhotoRecord, StoreError> {
    if let Some(f) = focus.filter(|f| !f.is_inside()) {
        PhotoId::checked(id)?;
        return Err(StoreError::BadFocus { x: f.x, y: f.y });
    }
    edit_record(paths, id, |record| record.focus = focus)
}

fn edit_record(paths: &RepoPaths, id: &str, change: impl FnOnce(&mut PhotoRecord)) -> Result<PhotoRecord, StoreError> {
    let id = PhotoId::checked(id)?;
    let writing = one_writer();
    edit_while_writing(&writing, paths, &id, |record| {
        change(record);
        Ok(())
    })
}

pub(crate) fn edit_while_writing<E: From<StoreError>>(
    _writing: &MutexGuard<'static, ()>,
    paths: &RepoPaths,
    id: &PhotoId,
    change: impl FnOnce(&mut PhotoRecord) -> Result<(), E>,
) -> Result<PhotoRecord, E> {
    let text = match fs::read_to_string(paths.json(id)) {
        Ok(text) => text,
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Err(StoreError::NotFound(id.0.clone()).into()),
        Err(e) => return Err(StoreError::from(e).into()),
    };
    let mut record: PhotoRecord = serde_json::from_str(&text).map_err(StoreError::from)?;
    change(&mut record)?;
    let edit = paths.edit_json(id);
    let write = || -> Result<(), StoreError> {
        fs::write(&edit, to_json(&record, text.contains("\r\n"))?)?;
        fs::rename(&edit, paths.json(id))?;
        Ok(())
    };
    if let Err(e) = write() {
        let _ = fs::remove_file(&edit);
        return Err(e.into());
    }
    Ok(record)
}

pub(crate) fn read_record(paths: &RepoPaths, id: &PhotoId) -> Result<Option<PhotoRecord>, StoreError> {
    read_existing(paths, id)
}

#[derive(Debug)]
pub enum RemoveError {
    Blocked { posts: Vec<String> },
    Failed(StoreError),
}

pub fn remove_photo(paths: &RepoPaths, id: &str) -> Result<(), RemoveError> {
    let id = PhotoId::checked(id).map_err(RemoveError::Failed)?;
    let writing = one_writer();
    let json = paths.json(&id);
    let images = paths.image_dir(&id);
    if !json.exists() && !images.exists() {
        return Err(RemoveError::Failed(StoreError::NotFound(id.0)));
    }
    let posts = posts_using(paths, &id).map_err(|e| RemoveError::Failed(e.into()))?;
    if !posts.is_empty() {
        return Err(RemoveError::Blocked { posts });
    }
    super::series::drop_cover(&writing, paths, &id).map_err(RemoveError::Failed)?;
    remove_file_if_exists(&json).and_then(|()| remove_dir_if_exists(&images)).map_err(|e| RemoveError::Failed(e.into()))
}

fn posts_using(paths: &RepoPaths, id: &PhotoId) -> io::Result<Vec<String>> {
    let root = paths.posts_dir();
    let mut found = Vec::new();
    let mut pending = vec![root.clone()];
    while let Some(dir) = pending.pop() {
        for entry in read_dir_or_empty(&dir)? {
            let path = entry?.path();
            if path.is_dir() {
                pending.push(path);
            } else if path.extension().is_some_and(|e| e == "md") && mentions(&readable(&fs::read(&path)?), &id.0) {
                let relative = path.strip_prefix(&root).unwrap_or(&path);
                found.push(relative.to_string_lossy().replace('\\', "/"));
            }
        }
    }
    found.sort();
    Ok(found)
}

fn readable(bytes: &[u8]) -> String {
    crate::posts::decode(bytes).map_or_else(|| String::from_utf8_lossy(bytes).into_owned(), |(text, _)| text)
}

pub(crate) fn mentions(text: &str, id: &str) -> bool {
    let joins_id = |c: Option<char>| c.is_some_and(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-');
    text.match_indices(id).any(|(at, _)| {
        let before = text[..at].chars().next_back();
        let after = text[at + id.len()..].chars().next();
        !joins_id(before) && !joins_id(after)
    })
}

pub struct Album {
    pub photos: Vec<PhotoRecord>,
    pub unreadable: Vec<String>,
    pub total_bytes: u64,
}

pub fn album(paths: &RepoPaths) -> io::Result<Album> {
    let mut photos = Vec::new();
    let mut unreadable = Vec::new();
    for name in names_in(&paths.data_dir())? {
        let Some(id) = name.strip_suffix(".json").and_then(PhotoId::parse) else { continue };
        match read_existing(paths, &id) {
            Ok(Some(record)) if record.id == id.0 => photos.push(record),
            Ok(None) => {}
            Ok(Some(_)) | Err(_) => unreadable.push(name),
        }
    }
    photos.sort_by(|a, b| b.taken.cmp(&a.taken).then_with(|| b.id.cmp(&a.id)));
    unreadable.sort();

    let mut total_bytes = 0;
    for name in names_in(&paths.images_dir())? {
        let Some(id) = PhotoId::parse(&name).filter(|id| paths.image_dir(id).is_dir()) else { continue };
        for entry in fs::read_dir(paths.image_dir(&id))? {
            let meta = entry?.metadata()?;
            if meta.is_file() {
                total_bytes += meta.len();
            }
        }
    }
    Ok(Album { photos, unreadable, total_bytes })
}

pub struct Imported {
    pub id: PhotoId,
    pub at: SystemTime,
}

pub fn imported(paths: &RepoPaths) -> io::Result<HashMap<Origin, Imported>> {
    let mut found = HashMap::new();
    for name in names_in(&paths.data_dir())? {
        let Some(id) = name.strip_suffix(".json").and_then(PhotoId::parse) else { continue };
        let at = fs::metadata(paths.json(&id))?.modified()?;
        match read_existing(paths, &id) {
            Ok(Some(record)) if record.id == id.0 => {
                found.insert(record.origin(), Imported { id, at });
            }
            Ok(_) => {}
            Err(e) => log::warn!("{name}: {e}"),
        }
    }
    Ok(found)
}

pub fn image_bytes(paths: &RepoPaths, id: &str, size: u32) -> Result<Vec<u8>, StoreError> {
    let id = PhotoId::checked(id)?;
    match fs::read(paths.image_dir(&id).join(format!("{size}.webp"))) {
        Err(e) if e.kind() == io::ErrorKind::NotFound => Err(StoreError::NotFound(format!("{}/{size}.webp", id.0))),
        other => Ok(other?),
    }
}

fn read_existing(paths: &RepoPaths, id: &PhotoId) -> Result<Option<PhotoRecord>, StoreError> {
    match fs::read_to_string(paths.json(id)) {
        Ok(text) => Ok(Some(serde_json::from_str(&text)?)),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.into()),
    }
}

fn to_json(record: &PhotoRecord, crlf: bool) -> Result<String, serde_json::Error> {
    Ok(with_line_ends(serde_json::to_string_pretty(record)? + "\n", crlf))
}

pub(crate) fn with_line_ends(text: String, crlf: bool) -> String {
    if crlf { text.replace('\n', "\r\n") } else { text }
}

fn read_dir_or_empty(dir: &Path) -> io::Result<Vec<io::Result<fs::DirEntry>>> {
    match fs::read_dir(dir) {
        Ok(entries) => Ok(entries.collect()),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(Vec::new()),
        Err(e) => Err(e),
    }
}

fn names_in(dir: &Path) -> io::Result<Vec<String>> {
    let mut names = Vec::new();
    for entry in read_dir_or_empty(dir)? {
        names.push(entry?.file_name().to_string_lossy().into_owned());
    }
    Ok(names)
}

fn remove_dir_if_exists(path: &Path) -> io::Result<()> {
    match fs::remove_dir_all(path) {
        Err(e) if e.kind() != io::ErrorKind::NotFound => Err(e),
        _ => Ok(()),
    }
}

fn remove_file_if_exists(path: &Path) -> io::Result<()> {
    match fs::remove_file(path) {
        Err(e) if e.kind() != io::ErrorKind::NotFound => Err(e),
        _ => Ok(()),
    }
}
