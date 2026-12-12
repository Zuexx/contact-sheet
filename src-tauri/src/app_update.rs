use serde::{Deserialize, Serialize};
use std::sync::{Mutex, PoisonError};
use tauri::{AppHandle, Manager, Runtime};
use tauri_plugin_updater::{Update, UpdaterExt};
use tauri_specta::Event;

#[derive(Serialize, Clone, specta::Type, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub current: String,
    pub version: String,
    pub notes: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, specta::Type, tauri_specta::Event, Debug)]
pub struct UpdateProgress {
    #[specta(type = specta_typescript::Number)]
    pub done: u64,
    #[specta(type = Option<specta_typescript::Number>)]
    pub total: Option<u64>,
}

pub struct UpdaterRegistered;

fn require_updater<R: Runtime>(app: &AppHandle<R>) -> Result<(), String> {
    app.try_state::<UpdaterRegistered>()
        .map(|_| ())
        .ok_or_else(|| tr!("這個版本不能自動更新", "This build can't update itself").to_string())
}

fn pending() -> &'static Mutex<Option<Update>> {
    static PENDING: Mutex<Option<Update>> = Mutex::new(None);
    &PENDING
}

fn no_network(e: tauri_plugin_updater::Error) -> String {
    log::info!("update: {e}");
    tr!("連不上 GitHub，稍後再試", "Couldn't reach GitHub. Try again later").to_string()
}

#[tauri::command]
#[specta::specta]
pub async fn update_check<R: Runtime>(app: AppHandle<R>) -> Result<Option<UpdateInfo>, String> {
    require_updater(&app)?;
    let update = app.updater().map_err(no_network)?.check().await.map_err(no_network)?;
    let info = update.as_ref().map(|u| UpdateInfo { current: u.current_version.clone(), version: u.version.clone(), notes: u.body.clone() });
    *pending().lock().unwrap_or_else(PoisonError::into_inner) = update;
    Ok(info)
}

#[tauri::command]
#[specta::specta]
pub async fn update_install<R: Runtime>(app: AppHandle<R>) -> Result<(), String> {
    require_updater(&app)?;
    let update = pending()
        .lock()
        .unwrap_or_else(PoisonError::into_inner)
        .clone()
        .ok_or_else(|| tr!("沒有可以安裝的新版", "No update to install").to_string())?;
    let mut done = 0u64;
    let progress_app = app.clone();
    update
        .download_and_install(
            move |n, total| {
                done += n as u64;
                let _ = UpdateProgress { done, total }.emit(&progress_app);
            },
            || {},
        )
        .await
        .map_err(|e| {
            log::warn!("update install: {e}");
            trf!("更新失敗：{}", "Update failed: {}", e)
        })?;
    app.restart();
}
