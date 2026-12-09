use tauri::{AppHandle, Runtime};
use tauri_specta::Event;

use crate::events;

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
