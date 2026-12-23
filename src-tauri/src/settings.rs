use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::photo::store::RepoPaths;
use crate::publish::git;

const FILE: &str = "settings.json";

pub const MIN_STATS_KEY: usize = 32;

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct Settings {
    pub repo: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub stats_key: Option<String>,
}

#[derive(Serialize, specta::Type, Clone, Debug, PartialEq, Eq)]
pub struct AppSettings {
    pub repo: Option<String>,
    pub has_stats_key: bool,
}

impl From<&Settings> for AppSettings {
    fn from(s: &Settings) -> Self {
        Self { repo: s.repo.clone(), has_stats_key: s.stats_key.is_some() }
    }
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

pub fn with_repo(config_dir: &Path, repo: String) -> std::io::Result<Settings> {
    let settings = Settings { repo: Some(repo), ..load(config_dir) };
    save(config_dir, &settings)?;
    Ok(settings)
}

pub fn set_stats_key(config_dir: &Path, key: &str) -> Result<Settings, String> {
    let key = key.trim();
    if !key.is_empty() && key.chars().count() < MIN_STATS_KEY {
        return Err(trf!("金鑰太短，至少要 {MIN_STATS_KEY} 個字", "The key is too short; it needs at least {MIN_STATS_KEY} characters"));
    }
    let settings = Settings { stats_key: (!key.is_empty()).then(|| key.to_string()), ..load(config_dir) };
    save(config_dir, &settings).map_err(|e| e.to_string())?;
    Ok(settings)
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
