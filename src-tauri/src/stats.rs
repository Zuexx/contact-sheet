use std::io::Write;
use std::path::Path;
use std::process::{Command, Stdio};

use base64::Engine;
use serde::Serialize;
use serde_json::Value;

#[derive(Serialize, specta::Type, Clone, Debug, PartialEq, Eq)]
pub struct Counts {
    pub id: String,
    pub views: u32,
    pub circles: u32,
}

#[derive(Serialize, specta::Type, Clone, Debug, PartialEq, Eq)]
pub struct Stats {
    pub photos: Vec<Counts>,
}

#[derive(Serialize, specta::Type, Clone, Debug, PartialEq, Eq)]
#[serde(tag = "kind")]
pub enum StatsError {
    NoKey,
    NoSite,
    Offline { detail: String },
    WrongKey,
    NotConfigured,
    NoDatabase,
    Server { status: u16 },
    BadReply,
}

pub fn curl_config(key: &str) -> String {
    let escaped = key.replace('\\', "\\\\").replace('"', "\\\"");
    format!("header = \"Authorization: Bearer {escaped}\"\n")
}

pub fn curl_args(url: &str) -> Vec<String> {
    ["-sS", "-L", "-m", "10", "-K", "-", "-H", "Accept: application/json", "-H", "User-Agent: contact-sheet-app", "-w", "\n%{http_code}", url]
        .into_iter()
        .map(str::to_string)
        .collect()
}

fn count(v: &Value, key: &str) -> Option<u32> {
    u32::try_from(v.get(key)?.as_u64()?).ok()
}

fn parse_body(body: &str) -> Result<Stats, StatsError> {
    let value: Value = serde_json::from_str(body).map_err(|_| StatsError::BadReply)?;
    let photos = value.get("photos").and_then(Value::as_object).ok_or(StatsError::BadReply)?;
    let mut list = photos
        .iter()
        .map(|(id, c)| Some(Counts { id: id.clone(), views: count(c, "views")?, circles: count(c, "circles")? }))
        .collect::<Option<Vec<_>>>()
        .ok_or(StatsError::BadReply)?;
    list.sort_by(|a, b| a.id.cmp(&b.id));
    Ok(Stats { photos: list })
}

fn error_code(body: &str) -> Option<String> {
    let value: Value = serde_json::from_str(body).ok()?;
    Some(value.get("error")?.as_str()?.to_string())
}

pub fn parse_reply(ok: bool, stdout: &[u8], stderr: &str) -> Result<Stats, StatsError> {
    if !ok {
        return Err(StatsError::Offline { detail: stderr.trim().to_string() });
    }
    let text = String::from_utf8_lossy(stdout);
    let (body, code) = text.rsplit_once('\n').ok_or(StatsError::BadReply)?;
    let status: u16 = code.trim().parse().map_err(|_| StatsError::BadReply)?;
    match (status, error_code(body).as_deref()) {
        (200, _) => parse_body(body),
        (401, _) => Err(StatsError::WrongKey),
        (503, Some("not-configured")) => Err(StatsError::NotConfigured),
        (503, Some("no-database")) => Err(StatsError::NoDatabase),
        (status, _) => Err(StatsError::Server { status }),
    }
}

pub fn fetch(repo: &Path, key: &str) -> Result<Stats, StatsError> {
    let site = crate::progress::site_url(repo).ok_or(StatsError::NoSite)?;
    let offline = |e: std::io::Error| StatsError::Offline { detail: e.to_string() };
    let mut cmd = Command::new("curl");
    cmd.args(curl_args(&format!("{site}/api/stats/"))).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    let mut child = cmd.spawn().map_err(offline)?;
    if let Some(mut stdin) = child.stdin.take() {
        stdin.write_all(curl_config(key).as_bytes()).map_err(offline)?;
    }
    let out = child.wait_with_output().map_err(offline)?;
    parse_reply(out.status.success(), &out.stdout, &String::from_utf8_lossy(&out.stderr))
}

pub fn new_key() -> Result<String, String> {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).map_err(|e| e.to_string())?;
    Ok(base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(bytes))
}
