use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::photo::store::RepoPaths;
use crate::publish::git;

const FILE: &str = "settings.json";

#[derive(Serialize, Deserialize, specta::Type, Clone, Debug, Default, PartialEq, Eq)]
pub struct Settings {
    pub repo: Option<String>,
}

pub fn load(config_dir: &Path) -> Settings {
    let path = config_dir.join(FILE);
    let Ok(text) = std::fs::read_to_string(&path) else { return Settings::default() };
    serde_json::from_str(&text).unwrap_or_else(|e| {
        log::warn!("{}: {e}", path.display());
        Settings::default()
    })
}

pub fn save(config_dir: &Path, settings: &Settings) -> std::io::Result<()> {
    std::fs::create_dir_all(config_dir)?;
    let text = serde_json::to_string_pretty(settings).map_err(std::io::Error::other)?;
    let tmp = config_dir.join(format!(".tmp-{FILE}"));
    std::fs::write(&tmp, text)?;
    std::fs::rename(tmp, config_dir.join(FILE))
}

pub fn validate_repo(dir: &Path) -> Result<RepoPaths, String> {
    let shown = dir.display();
    let canonical = dir.canonicalize().map_err(|e| trf!("找不到資料夾 {shown}：{e}", "Can't open folder {shown}: {e}"))?;
    let paths = RepoPaths::new(dir.to_path_buf());
    if !paths.data_dir().is_dir() {
        return Err(trf!(
            "{shown} 裡沒有 site/src/data/photos，請選 contact-sheet 資料夾",
            "{shown} has no site/src/data/photos; choose the contact-sheet folder"
        ));
    }
    let not_repo = || trf!("{shown} 不是 git repo 的最上層", "{shown} is not the top of a git repo");
    let top = git(dir, &["rev-parse", "--show-toplevel"]).map_err(|_| not_repo())?;
    let top = PathBuf::from(String::from_utf8_lossy(&top).trim());
    if top.canonicalize().ok() != Some(canonical) {
        return Err(not_repo());
    }
    Ok(paths)
}
