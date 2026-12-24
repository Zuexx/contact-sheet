use std::collections::{BTreeSet, HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Condvar, Mutex, PoisonError};
use std::time::SystemTime;

use rayon::prelude::*;
use serde::{Deserialize, Serialize};

use super::original::Original;
use super::process::{self, identify_kind, process};
use super::record::{Origin, PhotoRecord};
use super::store::{self, Imported, PhotoId, RepoPaths, StoreError, Write};

const MAX_PIXELS_IN_FLIGHT: u64 = 120_000_000;

#[derive(Serialize, specta::Type, Debug, Clone, PartialEq, Eq)]
#[serde(tag = "kind")]
pub enum Candidate {
    New { source: String, render: bool },
    Duplicate { source: String, id: String, imported: String, render: bool },
    DuplicateInBatch { source: String },
    Unsupported { source: String, reason: String },
}

#[derive(Deserialize, specta::Type, Debug, Clone)]
pub struct ImportJob {
    pub source: String,
    pub mode: Write,
}

#[derive(Serialize, Deserialize, specta::Type, tauri_specta::Event, Debug, Clone, PartialEq, Eq)]
#[serde(tag = "kind")]
pub enum ImportEvent {
    Started { source: String },
    Done { source: String, id: String },
    Failed { source: String, reason: String },
}

#[derive(Serialize, specta::Type, Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
pub struct Camera {
    pub make: String,
    pub model: String,
}

#[derive(Serialize, specta::Type, Debug, Default, PartialEq, Eq)]
pub struct ImportSummary {
    pub done: u32,
    pub failed: u32,
    pub cancelled: u32,
    pub unknown_cameras: Vec<Camera>,
}

pub fn scan(paths: &RepoPaths, picked: Vec<PathBuf>) -> Vec<Candidate> {
    let mut found = Vec::new();
    let mut files = Vec::new();
    for path in picked {
        if path.is_dir() {
            match photos_in(&path) {
                Ok(inside) => files.extend(inside),
                Err(e) => found.push(Candidate::Unsupported { source: shown(&path), reason: e.to_string() }),
            }
        } else {
            files.push(path);
        }
    }

    let imported = store::imported(paths).map_err(|e| StoreError::Io(e).to_string());
    let mut seen_files = HashSet::new();
    let mut seen_origins = HashSet::new();
    for path in files {
        if seen_files.insert(fs::canonicalize(&path).unwrap_or_else(|_| path.clone())) {
            found.push(match &imported {
                Ok(imported) => candidate(imported, &path, &mut seen_origins),
                Err(reason) => Candidate::Unsupported { source: shown(&path), reason: reason.clone() },
            });
        }
    }
    found
}

fn photos_in(dir: &Path) -> std::io::Result<Vec<PathBuf>> {
    let mut files = Vec::new();
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let hidden = entry.file_name().to_string_lossy().starts_with('.');
        if !hidden && entry.path().is_file() {
            files.push(entry.path());
        }
    }
    files.sort();
    Ok(files)
}

fn candidate(imported: &HashMap<Origin, Imported>, path: &Path, seen_origins: &mut HashSet<Origin>) -> Candidate {
    let source = shown(path);
    let (origin, render) = match kind_of(&Original::new(path.to_path_buf())) {
        Ok(found) => found,
        Err(reason) => return Candidate::Unsupported { source, reason },
    };
    if !seen_origins.insert(origin.clone()) {
        return Candidate::DuplicateInBatch { source };
    }
    match imported.get(&origin) {
        None => Candidate::New { source, render },
        Some(found) => Candidate::Duplicate { source, id: found.id.as_str().to_string(), imported: local_date(found.at), render },
    }
}

fn origin_of(original: &Original) -> Result<Origin, String> {
    kind_of(original).map(|(origin, _)| origin)
}

fn kind_of(original: &Original) -> Result<(Origin, bool), String> {
    let file = original.open().map_err(|e| e.to_string())?;
    let modified = original.modified().map_err(|e| e.to_string())?;
    identify_kind(file, original.file_name(), modified).map_err(|e| e.to_string())
}

fn local_date(at: SystemTime) -> String {
    jiff::Zoned::try_from(at).map(|z| z.strftime("%Y-%m-%d").to_string()).unwrap_or_default()
}

static PREVIEWS: Budget = Budget::new(MAX_PIXELS_IN_FLIGHT);

pub fn thumbnail(source: &Path) -> Option<Vec<u8>> {
    let original = Original::new(source.to_path_buf());
    if let Some(embedded) = process::embedded_thumbnail(original.open().ok()?) {
        return Some(embedded);
    }
    let _permit = PREVIEWS.acquire(process::pixels(original.open().ok()?).ok()?);
    process::preview(&original.read().ok()?)
}

fn shown(path: &Path) -> String {
    path.to_string_lossy().into_owned()
}

enum Outcome {
    Done(Camera),
    Failed,
    Cancelled,
}

pub fn run(
    paths: &RepoPaths,
    jobs: Vec<ImportJob>,
    series: Option<&str>,
    cancel: &AtomicBool,
    emit: impl Fn(ImportEvent) + Sync,
) -> Result<ImportSummary, StoreError> {
    run_with_budget(paths, jobs, series, cancel, &Budget::new(MAX_PIXELS_IN_FLIGHT), emit)
}

pub(crate) fn run_with_budget(
    paths: &RepoPaths,
    jobs: Vec<ImportJob>,
    series: Option<&str>,
    cancel: &AtomicBool,
    budget: &Budget,
    emit: impl Fn(ImportEvent) + Sync,
) -> Result<ImportSummary, StoreError> {
    if let Some(slug) = series
        && !super::series::read(paths)?.iter().any(|s| s.slug == slug)
    {
        return Err(StoreError::NoSeries(slug.to_string()));
    }
    let claims = store::imported(paths)
        .map(|found| Claims(Mutex::new(found.into_iter().map(|(origin, imported)| (origin, imported.id)).collect())))
        .map_err(|e| StoreError::Io(e).to_string());
    let outcomes: Vec<Outcome> = jobs
        .into_par_iter()
        .map(|job| {
            if cancel.load(Ordering::SeqCst) {
                return Outcome::Cancelled;
            }
            let claims = match &claims {
                Ok(claims) => claims,
                Err(reason) => {
                    emit(ImportEvent::Failed { source: job.source, reason: reason.clone() });
                    return Outcome::Failed;
                }
            };
            match import_one(paths, &job, series, claims, budget, cancel, &emit) {
                Ok(None) => Outcome::Cancelled,
                Ok(Some(record)) => {
                    emit(ImportEvent::Done { source: job.source, id: record.id });
                    Outcome::Done(Camera { make: record.make.trim().to_string(), model: record.model.trim().to_string() })
                }
                Err(reason) => {
                    emit(ImportEvent::Failed { source: job.source, reason });
                    Outcome::Failed
                }
            }
        })
        .collect();

    let known = known_cameras(paths);
    let mut unknown = BTreeSet::new();
    let mut summary = ImportSummary::default();
    for outcome in outcomes {
        match outcome {
            Outcome::Done(camera) => {
                summary.done += 1;
                if let Some(known) = &known
                    && !camera.model.is_empty()
                    && !known.contains(&camera.model)
                    && !is_iphone(&camera)
                {
                    unknown.insert(camera);
                }
            }
            Outcome::Failed => summary.failed += 1,
            Outcome::Cancelled => summary.cancelled += 1,
        }
    }
    summary.unknown_cameras = unknown.into_iter().collect();
    Ok(summary)
}

struct Claims(Mutex<HashMap<Origin, PhotoId>>);

impl Claims {
    fn claim(&self, origin: Origin, mode: Write) -> Result<(PhotoId, Write), String> {
        let mut claimed = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        match (claimed.get(&origin), mode) {
            (Some(id), Write::New) => Err(StoreError::Exists(id.as_str().to_string()).to_string()),
            (Some(id), Write::Replace) => Ok((id.clone(), Write::Replace)),
            (None, _) => {
                let id = PhotoId::random();
                claimed.insert(origin, id.clone());
                Ok((id, Write::New))
            }
        }
    }
}

fn import_one(
    paths: &RepoPaths,
    job: &ImportJob,
    series: Option<&str>,
    claims: &Claims,
    budget: &Budget,
    cancel: &AtomicBool,
    emit: &(impl Fn(ImportEvent) + Sync),
) -> Result<Option<PhotoRecord>, String> {
    let original = Original::new(PathBuf::from(&job.source));
    let (id, mode) = claims.claim(origin_of(&original)?, job.mode)?;
    let pixels = process::pixels(original.open().map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    let processed = {
        let _permit = budget.acquire(pixels);
        if cancel.load(Ordering::SeqCst) {
            return Ok(None);
        }
        emit(ImportEvent::Started { source: job.source.clone() });
        let bytes = original.read().map_err(|e| e.to_string())?;
        let modified = original.modified().map_err(|e| e.to_string())?;
        process(&bytes, original.file_name(), modified, &id).map_err(|e| e.to_string())?
    };
    store::commit_photo(paths, processed, mode, series).map(Some).map_err(|e| e.to_string())
}

fn is_iphone(camera: &Camera) -> bool {
    camera.make.trim() == "Apple" && camera.model.trim().starts_with("iPhone")
}

fn known_cameras(paths: &RepoPaths) -> Option<HashSet<String>> {
    let path = paths.cameras_json();
    let read = fs::read_to_string(&path)
        .map_err(|e| e.to_string())
        .and_then(|text| serde_json::from_str::<serde_json::Map<String, serde_json::Value>>(&text).map_err(|e| e.to_string()));
    match read {
        Ok(table) => Some(table.into_iter().map(|(model, _)| model).collect()),
        Err(e) => {
            log::warn!("{}: {e}", path.display());
            None
        }
    }
}

pub struct Budget {
    limit: u64,
    used: Mutex<u64>,
    freed: Condvar,
}

impl Budget {
    pub const fn new(limit: u64) -> Self {
        Self { limit, used: Mutex::new(0), freed: Condvar::new() }
    }

    pub fn acquire(&self, want: u64) -> Permit<'_> {
        let want = want.min(self.limit);
        let mut used = self.used.lock().unwrap_or_else(PoisonError::into_inner);
        while *used + want > self.limit {
            used = self.freed.wait(used).unwrap_or_else(PoisonError::into_inner);
        }
        *used += want;
        Permit { budget: self, held: want }
    }
}

pub struct Permit<'a> {
    budget: &'a Budget,
    held: u64,
}

impl Drop for Permit<'_> {
    fn drop(&mut self) {
        let mut used = self.budget.used.lock().unwrap_or_else(PoisonError::into_inner);
        *used -= self.held;
        self.budget.freed.notify_all();
    }
}

#[derive(Default)]
pub struct Importing(Mutex<Option<Arc<AtomicBool>>>);

impl Importing {
    pub fn start(&self) -> Result<ImportRun<'_>, String> {
        let mut running = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        if running.is_some() {
            return Err(tr!("已經有匯入正在進行", "An import is already running").into());
        }
        let cancel = Arc::new(AtomicBool::new(false));
        *running = Some(Arc::clone(&cancel));
        Ok(ImportRun { owner: self, cancel })
    }

    pub fn cancel(&self) -> bool {
        let running = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        running.as_ref().map(|flag| flag.store(true, Ordering::SeqCst)).is_some()
    }
}

pub struct ImportRun<'a> {
    owner: &'a Importing,
    pub cancel: Arc<AtomicBool>,
}

impl Drop for ImportRun<'_> {
    fn drop(&mut self) {
        *self.owner.0.lock().unwrap_or_else(PoisonError::into_inner) = None;
    }
}
