#[macro_use]
mod i18n;
mod app_update;
mod commands;
pub mod events;
pub mod ipc;
mod logging;
pub mod photo;
pub mod posts;
pub mod publish;
pub mod progress;
pub mod settings;
pub mod stats;

pub use ipc::SpectaRuntime;
pub use logging::LogPlacement;
use tauri::Manager;

#[cfg(test)]
mod commands_tests;
#[cfg(test)]
mod logging_tests;
#[cfg(test)]
mod posts_tests;
#[cfg(test)]
mod publish_tests;
#[cfg(test)]
mod progress_tests;
#[cfg(test)]
mod publish_git_tests;
#[cfg(test)]
mod settings_tests;
#[cfg(test)]
mod stats_tests;

#[cfg(all(feature = "bridge", not(debug_assertions)))]
compile_error!("feature `bridge` is for e2e only and must never be in a release build");

#[cfg(feature = "bridge")]
#[doc(hidden)]
pub mod bridge_direct {
    pub use crate::commands::greet;
}

pub fn invoke_handler<R: SpectaRuntime>() -> impl Fn(tauri::ipc::Invoke<R>) -> bool + Send + Sync + 'static {
    R::specta_builder().invoke_handler()
}

pub fn setup<R: SpectaRuntime>(app: &tauri::AppHandle<R>) -> Result<(), String> {
    setup_with(app, LogPlacement::Standard)
}

pub fn setup_with<R: SpectaRuntime>(app: &tauri::AppHandle<R>, placement: LogPlacement) -> Result<(), String> {
    app.plugin(logging::plugin(logging::log_policy(cfg!(debug_assertions), placement)))
        .map_err(|e| e.to_string())?;
    logging::install_panic_hook();
    R::specta_builder().mount_events(app);
    let repo = match app.path().app_config_dir() {
        Ok(dir) => commands::open_saved_repo(&dir),
        Err(e) => {
            log::warn!("config dir: {e}");
            None
        }
    };
    app.manage(commands::ActiveRepo::new(repo));
    app.manage(photo::import::Importing::default());
    app.manage(std::sync::Arc::new(progress::ApiCache::default()));
    Ok(())
}

pub fn context<R: tauri::Runtime>() -> tauri::Context<R> {
    tauri::generate_context!()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(app_update::UpdaterRegistered)
        .setup(|app| Ok(setup(app.handle())?))
        .invoke_handler(invoke_handler())
        .run(context())
        .expect("error while running tauri application");
}
