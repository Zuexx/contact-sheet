use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::Serialize;
use tauri::{AppHandle, Manager, Runtime, State};
use tauri_specta::Event;

use crate::events;
use crate::ipc::RawBytes;
use crate::photo::import::{self, Candidate, ImportJob, ImportSummary, Importing};
use crate::photo::record::{Focus, PhotoRecord};
use crate::photo::series::{self, Assigned, Series, SeriesError};
use crate::photo::store::{self, RemoveError, RepoPaths};
use crate::posts::{self, PostError, Posts};
use crate::publish::{self, Change, PublishState};
use crate::settings::{self, AppSettings};
use crate::stats::{self, Stats, StatsError};

pub fn greet(name: &str) -> Result<String, String> {
    let name = name.trim();
    if name.is_empty() {
        return Err(tr!("請輸入名字", "Please enter a name").into());
    }
    Ok(trf!("你好，{name}！", "Hello, {name}!"))
}

#[tauri::command]
#[specta::specta]
pub fn hello<R: Runtime>(app: AppHandle<R>, name: String) -> Result<String, String> {
    let reply = greet(&name)?;
    events::Greeted(reply.clone()).emit(&app).map_err(|e| e.to_string())?;
    Ok(reply)
}

#[tauri::command]
#[specta::specta]
pub fn report_frontend_error(report: String) {
    log::error!(target: "frontend", "{report}");
}

pub struct ActiveRepo(Mutex<Option<RepoPaths>>);

impl ActiveRepo {
    pub fn new(repo: Option<RepoPaths>) -> Self {
        Self(Mutex::new(repo))
    }

    fn get(&self) -> Result<RepoPaths, String> {
        self.0
            .lock()
            .map_err(|e| e.to_string())?
            .clone()
            .ok_or_else(|| tr!("還沒選 contact-sheet 資料夾", "No contact-sheet folder chosen yet").into())
    }

    fn set(&self, repo: RepoPaths) -> Result<(), String> {
        *self.0.lock().map_err(|e| e.to_string())? = Some(repo);
        Ok(())
    }
}

pub fn open_saved_repo(config_dir: &Path) -> Option<RepoPaths> {
    let saved = settings::load(config_dir).repo?;
    let repo = settings::validate_repo(Path::new(&saved)).map_err(|e| log::warn!("{saved}: {e}")).ok()?;
    clean(&repo);
    Some(repo)
}

fn clean(repo: &RepoPaths) {
    match store::clean_leftovers(repo) {
        Ok(0) => {}
        Ok(n) => log::info!("recovered {n} unfinished photo writes"),
        Err(e) => log::warn!("clean leftovers: {e}"),
    }
}

fn config_dir<R: Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    app.path().app_config_dir().map_err(|e| e.to_string())
}

#[tauri::command]
#[specta::specta]
pub fn get_settings<R: Runtime>(app: AppHandle<R>) -> Result<AppSettings, String> {
    Ok(AppSettings::from(&settings::load(&config_dir(&app)?)))
}

#[tauri::command]
#[specta::specta]
pub async fn pick_folder<R: Runtime>(app: AppHandle<R>) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;
    let picked = tauri::async_runtime::spawn_blocking(move || app.dialog().file().blocking_pick_folder())
        .await
        .map_err(|e| e.to_string())?;
    picked.map(|p| p.into_path().map(|p| p.to_string_lossy().into_owned()).map_err(|e| e.to_string())).transpose()
}

#[tauri::command]
#[specta::specta]
pub async fn pick_import<R: Runtime>(app: AppHandle<R>, folders: bool) -> Result<Vec<String>, String> {
    use tauri_plugin_dialog::DialogExt;
    let picked = tauri::async_runtime::spawn_blocking(move || {
        let dialog = app.dialog().file();
        if folders { dialog.blocking_pick_folders() } else { dialog.blocking_pick_files() }
    })
    .await
    .map_err(|e| e.to_string())?;
    picked
        .unwrap_or_default()
        .into_iter()
        .map(|p| p.into_path().map(|p| p.to_string_lossy().into_owned()).map_err(|e| e.to_string()))
        .collect()
}

#[tauri::command]
#[specta::specta]
pub async fn choose_repo<R: Runtime>(app: AppHandle<R>, active: State<'_, ActiveRepo>, path: String) -> Result<AppSettings, String> {
    let repo = settings::validate_repo(Path::new(&path))?;
    let saved = settings::with_repo(&config_dir(&app)?, path).map_err(|e| e.to_string())?;
    clean(&repo);
    active.set(repo)?;
    Ok(AppSettings::from(&saved))
}

#[tauri::command]
#[specta::specta]
pub async fn read_stats<R: Runtime>(app: AppHandle<R>, active: State<'_, ActiveRepo>) -> Result<Stats, StatsError> {
    let offline = |detail: String| StatsError::Offline { detail };
    let key = settings::load(&config_dir(&app).map_err(offline)?).stats_key.ok_or(StatsError::NoKey)?;
    let repo = active.get().map_err(|_| StatsError::NoSite)?;
    tauri::async_runtime::spawn_blocking(move || stats::fetch(repo.root(), &key)).await.map_err(|e| offline(e.to_string()))?
}

#[tauri::command]
#[specta::specta]
pub fn set_stats_key<R: Runtime>(app: AppHandle<R>, key: String) -> Result<AppSettings, String> {
    Ok(AppSettings::from(&settings::set_stats_key(&config_dir(&app)?, &key)?))
}

#[tauri::command]
#[specta::specta]
pub fn generate_stats_key<R: Runtime>(app: AppHandle<R>) -> Result<String, String> {
    let key = stats::new_key()?;
    settings::set_stats_key(&config_dir(&app)?, &key)?;
    Ok(key)
}

#[derive(Serialize, specta::Type)]
pub struct Library {
    photos: Vec<PhotoRecord>,
    unreadable: Vec<String>,
    #[specta(type = specta_typescript::Number)]
    total_bytes: u64,
    unpublished: Vec<String>,
    pending: Vec<Change>,
    series: Vec<Series>,
    series_error: Option<String>,
    published_series: Vec<String>,
}

#[tauri::command]
#[specta::specta]
pub async fn list_photos(active: State<'_, ActiveRepo>) -> Result<Library, String> {
    let repo = active.get()?;
    let album = store::album(&repo).map_err(|e| e.to_string())?;
    let pending = publish::pending(repo.root())?;
    let (series, series_error) = match series::read(&repo) {
        Ok(list) => (list, None),
        Err(e) => (Vec::new(), Some(e.to_string())),
    };
    Ok(Library {
        photos: album.photos,
        unreadable: album.unreadable,
        total_bytes: album.total_bytes,
        unpublished: publish::unpublished_ids(&pending),
        pending,
        series,
        series_error,
        published_series: series::published(repo.root()),
    })
}

#[tauri::command]
#[specta::specta]
pub async fn update_text(
    active: State<'_, ActiveRepo>,
    id: String,
    title: String,
    caption: String,
) -> Result<PhotoRecord, String> {
    store::update_text(&active.get()?, &id, &title, &caption).map_err(|e| e.to_string())
}

#[tauri::command]
#[specta::specta]
pub async fn update_focus(active: State<'_, ActiveRepo>, id: String, focus: Option<Focus>) -> Result<PhotoRecord, String> {
    store::update_focus(&active.get()?, &id, focus).map_err(|e| e.to_string())
}

#[derive(Serialize, specta::Type, Debug, PartialEq, Eq)]
#[serde(tag = "kind")]
pub enum RemoveFailure {
    Blocked { posts: Vec<String> },
    Failed { message: String },
}

#[tauri::command]
#[specta::specta]
pub async fn remove_photo(active: State<'_, ActiveRepo>, id: String) -> Result<(), RemoveFailure> {
    let repo = active.get().map_err(|message| RemoveFailure::Failed { message })?;
    store::remove_photo(&repo, &id).map_err(|e| match e {
        RemoveError::Blocked { posts } => RemoveFailure::Blocked { posts },
        RemoveError::Failed(e) => RemoveFailure::Failed { message: e.to_string() },
    })
}

#[tauri::command]
#[specta::specta]
pub async fn photo_image(active: State<'_, ActiveRepo>, id: String, size: u32) -> Result<RawBytes, String> {
    store::image_bytes(&active.get()?, &id, size).map(RawBytes).map_err(|e| e.to_string())
}

#[tauri::command]
#[specta::specta]
pub async fn import_thumbnail(source: String) -> Result<RawBytes, String> {
    tauri::async_runtime::spawn_blocking(move || import::thumbnail(&PathBuf::from(source)))
        .await
        .map_err(|e| e.to_string())?
        .map(RawBytes)
        .ok_or_else(|| tr!("沒有內嵌的縮圖", "No embedded thumbnail").to_string())
}

#[tauri::command]
#[specta::specta]
pub async fn scan_import(active: State<'_, ActiveRepo>, paths: Vec<String>) -> Result<Vec<Candidate>, String> {
    let repo = active.get()?;
    let picked = paths.into_iter().map(PathBuf::from).collect();
    tauri::async_runtime::spawn_blocking(move || import::scan(&repo, picked)).await.map_err(|e| e.to_string())
}

#[tauri::command]
#[specta::specta]
pub async fn run_import<R: Runtime>(
    app: AppHandle<R>,
    active: State<'_, ActiveRepo>,
    importing: State<'_, Importing>,
    jobs: Vec<ImportJob>,
    series: Option<String>,
) -> Result<ImportSummary, String> {
    let repo = active.get()?;
    let running = importing.start()?;
    let cancel = std::sync::Arc::clone(&running.cancel);
    let summary = tauri::async_runtime::spawn_blocking(move || {
        import::run(&repo, jobs, series.as_deref(), &cancel, |event| {
            if let Err(e) = event.emit(&app) {
                log::warn!("import event: {e}");
            }
        })
    })
    .await
    .map_err(|e| e.to_string())?;
    drop(running);
    summary.map_err(|e| e.to_string())
}

#[tauri::command]
#[specta::specta]
pub fn cancel_import(importing: State<'_, Importing>) -> bool {
    importing.cancel()
}

async fn with_repo<T: Send + 'static>(
    active: State<'_, ActiveRepo>,
    work: impl FnOnce(&Path) -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    let repo = active.get()?;
    tauri::async_runtime::spawn_blocking(move || work(repo.root())).await.map_err(|e| e.to_string())?
}

#[tauri::command]
#[specta::specta]
pub async fn pending_changes(active: State<'_, ActiveRepo>) -> Result<Vec<Change>, String> {
    with_repo(active, publish::pending).await
}

#[tauri::command]
#[specta::specta]
pub async fn publish_state(active: State<'_, ActiveRepo>) -> Result<PublishState, String> {
    with_repo(active, publish::state).await
}

#[tauri::command]
#[specta::specta]
pub async fn publish_commit(active: State<'_, ActiveRepo>, message: String) -> Result<String, String> {
    with_repo(active, move |repo| publish::commit(repo, &message)).await
}

#[tauri::command]
#[specta::specta]
pub async fn publish_push(active: State<'_, ActiveRepo>) -> Result<(), String> {
    with_repo(active, publish::push).await
}

#[tauri::command]
#[specta::specta]
pub async fn sync_main(active: State<'_, ActiveRepo>) -> Result<(), String> {
    with_repo(active, publish::sync_main).await
}

#[tauri::command]
#[specta::specta]
pub async fn publish_progress(
    active: State<'_, ActiveRepo>,
    cache: State<'_, std::sync::Arc<crate::progress::ApiCache>>,
) -> Result<crate::progress::Progress, String> {
    let cache = std::sync::Arc::clone(&cache);
    with_repo(active, move |repo| crate::progress::progress(repo, &cache, std::time::Instant::now())).await
}

async fn with_posts<T: Send + 'static>(
    active: State<'_, ActiveRepo>,
    work: impl FnOnce(&RepoPaths) -> Result<T, PostError> + Send + 'static,
) -> Result<T, PostError> {
    let repo = active.get().map_err(|message| PostError::Failed { message })?;
    tauri::async_runtime::spawn_blocking(move || work(&repo))
        .await
        .map_err(|e| PostError::Failed { message: e.to_string() })?
}

async fn with_series<T: Send + 'static>(
    active: State<'_, ActiveRepo>,
    work: impl FnOnce(&RepoPaths) -> Result<T, SeriesError> + Send + 'static,
) -> Result<T, SeriesError> {
    let repo = active.get().map_err(|message| SeriesError::Store { message })?;
    tauri::async_runtime::spawn_blocking(move || work(&repo))
        .await
        .map_err(|e| SeriesError::Store { message: e.to_string() })?
}

#[tauri::command]
#[specta::specta]
pub async fn create_series(active: State<'_, ActiveRepo>, slug: String, name: String) -> Result<Vec<Series>, SeriesError> {
    with_series(active, move |repo| series::create(repo, &slug, &name)).await
}

#[tauri::command]
#[specta::specta]
pub async fn rename_series(active: State<'_, ActiveRepo>, slug: String, name: String, to: String) -> Result<Vec<Series>, SeriesError> {
    with_series(active, move |repo| series::rename(repo, &slug, &name, &to)).await
}

#[tauri::command]
#[specta::specta]
pub async fn set_series_cover(active: State<'_, ActiveRepo>, slug: String, id: Option<String>) -> Result<Vec<Series>, SeriesError> {
    with_series(active, move |repo| series::set_cover(repo, &slug, id.as_deref())).await
}

#[tauri::command]
#[specta::specta]
pub async fn set_series(active: State<'_, ActiveRepo>, id: String, series: Option<String>) -> Result<Assigned, SeriesError> {
    with_series(active, move |repo| series::assign(repo, &id, series.as_deref())).await
}

#[tauri::command]
#[specta::specta]
pub async fn list_posts(active: State<'_, ActiveRepo>) -> Result<Posts, PostError> {
    with_posts(active, posts::list).await
}

#[tauri::command]
#[specta::specta]
pub async fn create_post(active: State<'_, ActiveRepo>, slug: String, text: String) -> Result<String, PostError> {
    with_posts(active, move |repo| posts::create(repo, &slug, &text)).await
}

#[tauri::command]
#[specta::specta]
pub async fn save_post(active: State<'_, ActiveRepo>, name: String, text: String, base: String) -> Result<String, PostError> {
    with_posts(active, move |repo| posts::save(repo, &name, &text, &base)).await
}

#[tauri::command]
#[specta::specta]
pub async fn rename_post(active: State<'_, ActiveRepo>, from: String, to: String, base: String) -> Result<(), PostError> {
    with_posts(active, move |repo| posts::rename(repo, &from, &to, &base)).await
}

#[tauri::command]
#[specta::specta]
pub async fn delete_post(active: State<'_, ActiveRepo>, name: String) -> Result<(), PostError> {
    with_posts(active, move |repo| posts::delete(repo, &name)).await
}

#[derive(Serialize, specta::Type, Debug, PartialEq, Eq)]
pub struct SiteInfo {
    time_zone: String,
}

#[tauri::command]
#[specta::specta]
pub async fn site_info(active: State<'_, ActiveRepo>) -> Result<SiteInfo, String> {
    with_repo(active, |repo| Ok(SiteInfo { time_zone: crate::progress::site_time_zone(repo) })).await
}
