#![cfg(test)]

use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpStream;
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::mpsc;
use std::time::Duration;

static SEQ: AtomicU32 = AtomicU32::new(0);

struct Tmp(PathBuf);

impl Tmp {
    fn new(tag: &str) -> Self {
        let p = std::env::temp_dir().join(format!(
            "contact-sheet-bridge-test-{}-{}-{}",
            std::process::id(),
            tag,
            SEQ.fetch_add(1, Ordering::SeqCst)
        ));
        let _ = std::fs::remove_dir_all(&p);
        std::fs::create_dir_all(&p).unwrap();
        Tmp(p)
    }
}

impl Drop for Tmp {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

struct Bridge {
    child: Child,
    addr: String,
    token: String,
    home: Tmp,
    _site: Tmp,
}

impl Drop for Bridge {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

struct Response {
    code: u16,
    head: String,
    body: String,
    raw: Vec<u8>,
}

impl Response {
    fn json(&self) -> serde_json::Value {
        serde_json::from_str(&self.body).unwrap_or_else(|_| serde_json::Value::String(self.body.clone()))
    }
}

impl Bridge {
    fn start() -> Bridge {
        let site = Tmp::new("site");
        let dist = site.0.join("dist");
        std::fs::create_dir_all(dist.join("assets")).unwrap();
        std::fs::write(dist.join("index.html"), "<!doctype html><title>contact-sheet</title>").unwrap();
        std::fs::write(dist.join("assets/app.js"), "console.log(1)").unwrap();
        std::fs::write(site.0.join("secret.txt"), "secret").unwrap();
        let home = Tmp::new("home");
        let mut child = Command::new(env!("CARGO_BIN_EXE_bridge"))
            .args(["--dist", &dist.to_string_lossy(), "--home", &home.0.to_string_lossy()])
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::inherit())
            .spawn()
            .unwrap();
        let mut line = String::new();
        BufReader::new(child.stdout.take().unwrap()).read_line(&mut line).unwrap();
        let hello: serde_json::Value = serde_json::from_str(&line).unwrap();
        Bridge {
            child,
            addr: format!("127.0.0.1:{}", hello["port"].as_u64().unwrap()),
            token: hello["token"].as_str().unwrap().to_string(),
            home,
            _site: site,
        }
    }

    fn connect(&self) -> TcpStream {
        let s = TcpStream::connect(&self.addr).unwrap();
        s.set_read_timeout(Some(Duration::from_secs(30))).unwrap();
        s
    }

    fn send(&self, method: &str, path: &str, token: Option<&str>, body: &str) -> Response {
        let mut s = self.connect();
        let auth = token.map(|t| format!("x-bridge-token: {t}\r\n")).unwrap_or_default();
        write!(s, "{method} {path} HTTP/1.1\r\nHost: x\r\n{auth}Content-Length: {}\r\n\r\n{body}", body.len()).unwrap();
        let mut all = Vec::new();
        s.read_to_end(&mut all).unwrap();
        let split = all.windows(4).position(|w| w == b"\r\n\r\n").map_or(all.len(), |at| at + 4);
        let head = String::from_utf8_lossy(&all[..split]).trim_end().to_string();
        let raw = all[split..].to_vec();
        let code = head.split(' ').nth(1).and_then(|c| c.parse().ok()).unwrap_or(0);
        Response { code, head: head.to_ascii_lowercase(), body: String::from_utf8_lossy(&raw).into_owned(), raw }
    }

    fn invoke(&self, cmd: &str, args: serde_json::Value) -> Response {
        self.send("POST", &format!("/invoke/{}", cmd.replace('|', "%7C")), Some(&self.token), &args.to_string())
    }

    fn events(&self) -> mpsc::Receiver<serde_json::Value> {
        let mut s = self.connect();
        write!(s, "GET /events?token={} HTTP/1.1\r\nHost: x\r\n\r\n", self.token).unwrap();
        let mut lines = BufReader::new(s).lines();
        let first = lines.next().unwrap().unwrap();
        assert!(first.starts_with("HTTP/1.1 200"), "{first}");
        let (tx, rx) = mpsc::channel();
        let (ready_tx, ready_rx) = mpsc::channel();
        std::thread::spawn(move || {
            for line in lines {
                let Ok(line) = line else { break };
                if line == ": ready" {
                    let _ = ready_tx.send(());
                }
                if let Some(data) = line.strip_prefix("data: ") {
                    let _ = tx.send(serde_json::from_str(data).unwrap());
                }
            }
        });
        ready_rx.recv_timeout(Duration::from_secs(10)).unwrap();
        rx
    }
}

fn registered_commands() -> Vec<String> {
    let src = include_str!("../src/ipc.rs");
    let open = "collect_commands![";
    let start = src.find(open).unwrap();
    let end = start + src[start..].find(']').unwrap();
    src[start + open.len()..end]
        .split(',')
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.split("::<").next().unwrap().rsplit("::").next().unwrap().to_string())
        .collect()
}

#[test]
fn every_registered_command_is_reachable_through_the_bridge() {
    let names = registered_commands();
    assert_eq!(
        names,
        [
            "set_locale",
            "hello",
            "report_frontend_error",
            "get_settings",
            "pick_folder",
            "pick_import",
            "choose_repo",
            "list_photos",
            "update_text",
            "update_focus",
            "remove_photo",
            "photo_image",
            "import_thumbnail",
            "scan_import",
            "run_import",
            "cancel_import",
            "pending_changes",
            "publish_state",
            "publish_commit",
            "publish_push",
            "sync_main",
            "publish_progress",
            "list_posts",
            "create_post",
            "save_post",
            "rename_post",
            "delete_post",
            "site_info",
            "create_series",
            "rename_series",
            "set_series_cover",
            "set_series",
            "read_stats",
            "set_stats_key",
            "generate_stats_key",
            "update_check",
            "update_install"
        ]
    );
    let b = Bridge::start();
    for name in &names {
        let res = b.invoke(name, serde_json::json!({}));
        assert!(!res.body.contains("not found"), "{name}: {}", res.body);
    }
    let res = b.invoke("nope", serde_json::json!({}));
    assert_eq!(res.code, 500);
    assert!(res.body.contains("not found"), "{}", res.body);
}

#[test]
fn commands_answer_like_direct_calls_and_errors_come_back_as_500() {
    let b = Bridge::start();
    let ok = b.invoke("hello", serde_json::json!({ "name": " 小明 " }));
    assert_eq!(ok.code, 200, "{}", ok.body);
    assert_eq!(ok.json(), serde_json::json!(contact_sheet_lib::bridge_direct::greet(" 小明 ").unwrap()));
    let err = b.invoke("hello", serde_json::json!({ "name": "  " }));
    assert_eq!(err.code, 500);
    assert_eq!(err.json(), serde_json::json!(contact_sheet_lib::bridge_direct::greet("  ").unwrap_err()));
}

#[test]
fn a_command_that_emits_reaches_sse_subscribers() {
    let b = Bridge::start();
    let rx = b.events();
    let res = b.invoke("hello", serde_json::json!({ "name": "Ann" }));
    assert_eq!(res.code, 200, "{}", res.body);
    let got = rx.recv_timeout(Duration::from_secs(10)).unwrap();
    assert_eq!(got, serde_json::json!({ "event": "greeted", "payload": res.json() }));
}

#[test]
fn emit_reaches_sse_subscribers_and_unknown_events_are_refused() {
    let b = Bridge::start();
    let rx = b.events();
    let res = b.send("POST", "/emit/greeted", Some(&b.token), "\"from a flow\"");
    assert_eq!(res.code, 204);
    let got = rx.recv_timeout(Duration::from_secs(10)).unwrap();
    assert_eq!(got, serde_json::json!({ "event": "greeted", "payload": "from a flow" }));
    assert_eq!(b.send("POST", "/emit/not-an-event", Some(&b.token), "null").code, 404);
}

#[test]
fn every_response_closes_its_connection() {
    let b = Bridge::start();
    let res = b.invoke("hello", serde_json::json!({ "name": "x" }));
    assert_eq!(res.code, 200);
    assert!(res.head.contains("connection: close"), "{}", res.head);
}

#[test]
fn idle_and_streaming_connections_never_hold_up_a_new_request() {
    let b = Bridge::start();
    let idle: Vec<_> = (0..50).map(|_| b.connect()).collect();
    let _events = b.events();
    for _ in 0..20 {
        assert_eq!(b.invoke("hello", serde_json::json!({ "name": "x" })).code, 200);
    }
    drop(idle);
}

#[test]
fn requests_without_the_token_are_forbidden() {
    let b = Bridge::start();
    let args = r#"{"name":"x"}"#;
    assert_eq!(b.send("POST", "/invoke/hello", None, args).code, 403);
    assert_eq!(b.send("POST", "/invoke/hello", Some("x"), args).code, 403);
    assert_eq!(b.send("GET", "/events", None, "").code, 403);
    assert_eq!(b.send("GET", "/events?token=x", None, "").code, 403);
    assert_eq!(b.send("POST", "/emit/greeted", None, "null").code, 403);
    assert_eq!(b.send("POST", "/invoke/hello", Some(&b.token), args).code, 200);
}

#[test]
fn plugin_command_names_are_url_decoded() {
    let b = Bridge::start();
    let res = b.invoke("plugin:app|version", serde_json::json!({}));
    assert_eq!(res.code, 200, "{}", res.body);
    assert!(res.json().is_string());
}

#[test]
fn serves_dist_files_and_refuses_paths_outside_it() {
    let b = Bridge::start();
    let index = b.send("GET", "/", None, "");
    assert_eq!(index.code, 200);
    assert!(index.head.contains("content-type: text/html"), "{}", index.head);
    assert!(index.body.contains("contact-sheet"));
    let js = b.send("GET", "/assets/app.js?v=1", None, "");
    assert!(js.head.contains("content-type: text/javascript"), "{}", js.head);
    for path in ["/../secret.txt", "/%2e%2e/secret.txt", "/assets/..%2f..%2fsecret.txt", "/missing.js"] {
        assert_eq!(b.send("GET", path, None, "").code, 404, "{path}");
    }
}

#[test]
fn app_data_stays_inside_the_given_home() {
    let b = Bridge::start();
    let res = b.invoke("plugin:path|resolve_directory", serde_json::json!({ "directory": 14 }));
    assert_eq!(res.code, 200, "{}", res.body);
    let dir = PathBuf::from(res.json().as_str().unwrap());
    assert!(dir.starts_with(&b.home.0) || dir.starts_with(b.home.0.canonicalize().unwrap()), "{}", dir.display());
    assert!(dir.ends_with("dev.zuexx.contactsheet.bridge"), "{}", dir.display());
}

fn contact_sheet_repo(id: &str, webp: &[u8]) -> Tmp {
    let repo = Tmp::new("repo");
    let ok = Command::new("git").args(["init", "-q"]).current_dir(&repo.0).status().unwrap().success();
    assert!(ok);
    let data = repo.0.join("site/src/data/photos");
    let images = repo.0.join("site/public/photos").join(id);
    std::fs::create_dir_all(&data).unwrap();
    std::fs::create_dir_all(&images).unwrap();
    std::fs::create_dir_all(repo.0.join("site/src/content/posts")).unwrap();
    std::fs::write(images.join("640.webp"), webp).unwrap();
    let record = serde_json::json!({
        "id": id, "file": "a.jpg", "taken": "2024-05-01T09:30:00", "width": 4, "height": 4, "sizes": [640],
        "placeholder": "", "color": "rgb(0 0 0)", "make": "", "model": "", "lens": null, "focal": null,
        "focal35": null, "aperture": null, "shutter": null, "iso": null, "ev": null, "title": "", "caption": ""
    });
    std::fs::write(data.join(format!("{id}.json")), serde_json::to_string_pretty(&record).unwrap() + "\n").unwrap();
    repo
}

#[test]
fn photo_commands_work_through_the_bridge_and_images_come_back_as_raw_bytes() {
    let id = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
    let webp: Vec<u8> = (0..=255u8).chain(0..=255u8).collect();
    let repo = contact_sheet_repo(id, &webp);
    let b = Bridge::start();

    let none = b.invoke("list_photos", serde_json::json!({}));
    assert_eq!(none.code, 500, "{}", none.body);
    assert_eq!(b.invoke("get_settings", serde_json::json!({})).json(), serde_json::json!({ "repo": null, "has_stats_key": false }));

    let path = repo.0.to_string_lossy().into_owned();
    let chosen = b.invoke("choose_repo", serde_json::json!({ "path": path }));
    assert_eq!(chosen.code, 200, "{}", chosen.body);
    assert_eq!(b.invoke("get_settings", serde_json::json!({})).json(), serde_json::json!({ "repo": path, "has_stats_key": false }));

    let library = b.invoke("list_photos", serde_json::json!({})).json();
    assert_eq!(library["photos"][0]["id"], id, "{library}");
    assert_eq!(library["total_bytes"], webp.len());
    assert_eq!(library["unpublished"], serde_json::json!([id]));

    let image = b.invoke("photo_image", serde_json::json!({ "id": id, "size": 640 }));
    assert_eq!(image.code, 200, "{}", image.body);
    assert!(image.head.contains("content-type: application/octet-stream"), "{}", image.head);
    assert_eq!(image.raw, webp);
    assert_eq!(b.invoke("photo_image", serde_json::json!({ "id": "../../x", "size": 640 })).code, 500);
    let missing = repo.0.join("missing.jpg").to_string_lossy().into_owned();
    assert_eq!(b.invoke("import_thumbnail", serde_json::json!({ "source": missing })).code, 500);

    let edited = b.invoke("update_text", serde_json::json!({ "id": id, "title": "標題", "caption": "說明" }));
    assert_eq!(edited.json()["title"], "標題", "{}", edited.body);
    let focused = b.invoke("update_focus", serde_json::json!({ "id": id, "focus": { "x": 50, "y": 20 } }));
    assert_eq!(focused.json()["focus"], serde_json::json!({ "x": 50, "y": 20 }), "{}", focused.body);
    assert_eq!(b.invoke("update_focus", serde_json::json!({ "id": id, "focus": { "x": 101, "y": 0 } })).code, 500);

    std::fs::write(repo.0.join("site/src/content/posts/a.md"), format!("![](photo:{id})\n")).unwrap();
    let blocked = b.invoke("remove_photo", serde_json::json!({ "id": id }));
    assert_eq!(blocked.code, 500);
    assert_eq!(blocked.json(), serde_json::json!({ "kind": "Blocked", "posts": ["a.md"] }));
    std::fs::remove_file(repo.0.join("site/src/content/posts/a.md")).unwrap();
    assert_eq!(b.invoke("remove_photo", serde_json::json!({ "id": id })).code, 200);
    assert!(!repo.0.join("site/public/photos").join(id).exists());
}

#[test]
fn post_commands_create_list_save_and_delete_through_the_bridge() {
    let repo = contact_sheet_repo("1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", b"webp");
    let b = Bridge::start();
    let none = b.invoke("list_posts", serde_json::json!({}));
    assert_eq!(none.code, 500);
    assert_eq!(none.json()["kind"], "Failed", "{}", none.body);
    let path = repo.0.to_string_lossy().into_owned();
    assert_eq!(b.invoke("choose_repo", serde_json::json!({ "path": path })).code, 200);

    let created = b.invoke("create_post", serde_json::json!({ "slug": "2026-12-10", "text": "---\ntitle: 新\n---\n" }));
    assert_eq!(created.code, 200, "{}", created.body);
    let version = created.json().as_str().unwrap().to_string();
    let again = b.invoke("create_post", serde_json::json!({ "slug": "2026-12-10", "text": "x" }));
    assert_eq!(again.json(), serde_json::json!({ "kind": "Exists" }));

    let list = b.invoke("list_posts", serde_json::json!({})).json();
    assert_eq!(
        list,
        serde_json::json!({ "posts": [{ "name": "2026-12-10", "text": "---\ntitle: 新\n---\n", "version": version, "published": false, "encoding": null }], "nested": [], "unreadable": [] })
    );

    let pending = b.invoke("pending_changes", serde_json::json!({})).json();
    assert!(
        pending.as_array().unwrap().contains(&serde_json::json!({ "path": "site/src/content/posts/2026-12-10.md", "kind": "Added" })),
        "{pending}"
    );

    let saved = b.invoke("save_post", serde_json::json!({ "name": "2026-12-10", "text": "改過\n", "base": version }));
    assert_eq!(saved.code, 200, "{}", saved.body);
    let stale = b.invoke("save_post", serde_json::json!({ "name": "2026-12-10", "text": "x", "base": version }));
    assert_eq!(stale.code, 500);
    assert_eq!(stale.json(), serde_json::json!({ "kind": "Conflict", "text": "改過\n", "version": saved.json() }));

    let renamed = b.invoke("rename_post", serde_json::json!({ "from": "2026-12-10", "to": "tokyo", "base": saved.json() }));
    assert_eq!(renamed.code, 200, "{}", renamed.body);
    assert_eq!(b.invoke("delete_post", serde_json::json!({ "name": "tokyo" })).code, 200);
    assert_eq!(b.invoke("delete_post", serde_json::json!({ "name": "tokyo" })).json(), serde_json::json!({ "kind": "NotFound" }));
    assert!(std::fs::read_dir(repo.0.join("site/src/content/posts")).unwrap().next().is_none());

    assert_eq!(b.invoke("site_info", serde_json::json!({})).json(), serde_json::json!({ "time_zone": "Asia/Taipei" }));
}

#[test]
fn import_commands_scan_run_and_report_progress_through_the_bridge() {
    let repo = contact_sheet_repo("1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", b"webp");
    let originals = Tmp::new("originals");
    let photo = originals.0.join("scan.png");
    image::RgbImage::from_pixel(8, 8, image::Rgb([10, 20, 30])).save(&photo).unwrap();
    std::fs::write(originals.0.join("notes.txt"), "hello").unwrap();
    let b = Bridge::start();
    let path = repo.0.to_string_lossy().into_owned();
    assert_eq!(b.invoke("choose_repo", serde_json::json!({ "path": path })).code, 200);

    let scanned = b.invoke("scan_import", serde_json::json!({ "paths": [originals.0.to_string_lossy()] })).json();
    let kinds: Vec<&str> = scanned.as_array().unwrap().iter().map(|c| c["kind"].as_str().unwrap()).collect();
    assert_eq!(kinds, ["Unsupported", "New"], "{scanned}");

    assert_eq!(b.invoke("cancel_import", serde_json::json!({})).json(), serde_json::json!(false));
    let rx = b.events();
    let jobs = serde_json::json!({ "jobs": [{ "source": photo.to_string_lossy(), "mode": "New" }], "series": null });
    let summary = b.invoke("run_import", jobs);
    assert_eq!(summary.code, 200, "{}", summary.body);
    assert_eq!(
        summary.json(),
        serde_json::json!({ "done": 1, "failed": 0, "cancelled": 0, "unknown_cameras": [] })
    );
    let started = rx.recv_timeout(Duration::from_secs(10)).unwrap();
    assert_eq!(started["payload"]["kind"], "Started", "{started}");
    assert_eq!(started["payload"]["source"], photo.to_string_lossy().as_ref());
    let event = rx.recv_timeout(Duration::from_secs(10)).unwrap();
    assert_eq!(event["payload"]["kind"], "Done", "{event}");
    assert_eq!(event["payload"]["source"], photo.to_string_lossy().as_ref());
    let id = event["payload"]["id"].as_str().unwrap();
    assert!(uuid::Uuid::try_parse(id).is_ok(), "{id}");
    assert!(repo.0.join("site/public/photos").join(id).join("640.webp").exists());

    let again = b.invoke("scan_import", serde_json::json!({ "paths": [photo.to_string_lossy()] })).json();
    assert_eq!(again[0]["kind"], "Duplicate", "{again}");
    assert_eq!(again[0]["id"], id);
}

#[test]
fn series_commands_create_rename_assign_and_set_the_cover_through_the_bridge() {
    let id = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
    let repo = contact_sheet_repo(id, b"webp");
    let json = repo.0.join("site/src/data/photos").join(format!("{id}.json"));
    let mut record: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(&json).unwrap()).unwrap();
    record["render"] = serde_json::json!({ "tool": "ComfyUI", "prompt": "塔" });
    std::fs::write(&json, serde_json::to_string_pretty(&record).unwrap() + "\n").unwrap();
    let b = Bridge::start();
    let path = repo.0.to_string_lossy().into_owned();
    assert_eq!(b.invoke("choose_repo", serde_json::json!({ "path": path })).code, 200);

    let library = b.invoke("list_photos", serde_json::json!({})).json();
    assert_eq!((&library["series"], &library["published_series"]), (&serde_json::json!([]), &serde_json::json!([])), "{library}");

    let created = b.invoke("create_series", serde_json::json!({ "slug": "taiwan", "name": "台灣" }));
    assert_eq!(created.json(), serde_json::json!([{ "slug": "taiwan", "name": "台灣" }]), "{}", created.body);
    let reserved = b.invoke("create_series", serde_json::json!({ "slug": "unknown", "name": "x" }));
    assert_eq!((reserved.code, reserved.json()), (500, serde_json::json!({ "kind": "Reserved" })));

    let assigned = b.invoke("set_series", serde_json::json!({ "id": id, "series": "taiwan" })).json();
    assert_eq!(assigned["record"]["series"], "taiwan", "{assigned}");
    let cover = b.invoke("set_series_cover", serde_json::json!({ "slug": "taiwan", "id": id })).json();
    assert_eq!(cover, serde_json::json!([{ "slug": "taiwan", "name": "台灣", "cover": id }]));

    let renamed = b.invoke("rename_series", serde_json::json!({ "slug": "taiwan", "name": "台灣各縣市", "to": "formosa" })).json();
    assert_eq!(renamed, serde_json::json!([{ "slug": "formosa", "name": "台灣各縣市", "cover": id }]));
    let library = b.invoke("list_photos", serde_json::json!({})).json();
    assert_eq!(library["photos"][0]["series"], "formosa", "{library}");
    assert_eq!(library["series"], renamed);

    let missing = b.invoke("set_series", serde_json::json!({ "id": id, "series": "nope" }));
    assert_eq!(missing.json(), serde_json::json!({ "kind": "NotFound", "slug": "nope" }));
}

#[test]
fn a_broken_series_file_still_lists_the_photos_and_names_the_file() {
    let id = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
    let repo = contact_sheet_repo(id, b"webp");
    std::fs::write(repo.0.join("site/src/data/series.json"), "<<<<<<< HEAD\n[]\n=======\n[]\n>>>>>>> x\n").unwrap();
    let b = Bridge::start();
    let path = repo.0.to_string_lossy().into_owned();
    assert_eq!(b.invoke("choose_repo", serde_json::json!({ "path": path })).code, 200);

    let listed = b.invoke("list_photos", serde_json::json!({}));
    assert_eq!(listed.code, 200, "{}", listed.body);
    let library = listed.json();
    assert_eq!(library["photos"][0]["id"], id, "{library}");
    assert_eq!(library["series"], serde_json::json!([]), "{library}");
    let error = library["series_error"].as_str().unwrap_or_default();
    assert!(error.contains("series.json"), "{library}");

    let created = b.invoke("create_series", serde_json::json!({ "slug": "taiwan", "name": "台灣" })).json();
    assert!(created["message"].as_str().unwrap_or_default().contains("series.json"), "{created}");
}

#[test]
fn choose_repo_refuses_a_folder_without_photos() {
    let b = Bridge::start();
    let empty = Tmp::new("empty");
    let res = b.invoke("choose_repo", serde_json::json!({ "path": empty.0.to_string_lossy() }));
    assert_eq!(res.code, 500, "{}", res.body);
    assert_eq!(b.invoke("get_settings", serde_json::json!({})).json(), serde_json::json!({ "repo": null, "has_stats_key": false }));
}

#[test]
fn closing_stdin_stops_the_bridge() {
    let mut b = Bridge::start();
    drop(b.child.stdin.take());
    for _ in 0..100 {
        if b.child.try_wait().unwrap().is_some() {
            return;
        }
        std::thread::sleep(Duration::from_millis(50));
    }
    panic!("bridge still running after stdin closed");
}

fn header_value<'a>(head: &'a str, name: &str) -> Option<&'a str> {
    head.lines().find_map(|l| l.strip_prefix(name)?.strip_prefix(':')).map(str::trim)
}

fn directives(policy: &str) -> std::collections::BTreeMap<String, Vec<String>> {
    policy
        .split(';')
        .filter_map(|d| {
            let mut tokens = d.split_whitespace();
            Some((tokens.next()?.to_string(), tokens.map(str::to_string).collect()))
        })
        .collect()
}

#[test]
fn html_carries_the_app_csp_so_browser_e2e_hits_the_same_blocks_as_the_app() {
    let b = Bridge::start();
    let page = b.send("GET", "/", None, "");
    let sent = header_value(&page.head, "content-security-policy").expect("index.html has a CSP header");
    let sent = directives(sent);
    let csp = contact_sheet_lib::context::<tauri::test::MockRuntime>().config().app.security.csp.clone().expect("tauri.conf.json sets a csp");
    let configured: std::collections::HashMap<String, tauri::utils::config::CspDirectiveSources> = csp.into();
    let configured: std::collections::BTreeMap<String, Vec<String>> = configured.into_iter().map(|(k, v)| (k, v.into())).collect();
    assert_eq!(sent.keys().collect::<Vec<_>>(), configured.keys().collect::<Vec<_>>());
    for (name, sources) in &configured {
        let mut want = sources.clone();
        if name == "connect-src" && !want.iter().any(|s| s == "'self'") {
            want.insert(0, "'self'".into());
        }
        assert_eq!(sent[name], want, "{name}");
    }
    assert!(sent["connect-src"].iter().any(|s| s == "'self'"), "bridge /invoke and /events need connect-src 'self'");
    let script = b.send("GET", "/assets/app.js", None, "");
    assert_eq!(header_value(&script.head, "content-security-policy"), None);
}

#[test]
fn stats_key_is_generated_once_and_never_handed_back() {
    let b = Bridge::start();
    assert_eq!(b.invoke("read_stats", serde_json::json!({})).json(), serde_json::json!({ "kind": "NoKey" }));
    let key = b.invoke("generate_stats_key", serde_json::json!({})).json();
    let key = key.as_str().unwrap_or_default().to_string();
    assert_eq!(key.len(), 43);
    let settings = b.invoke("get_settings", serde_json::json!({}));
    assert_eq!(settings.json(), serde_json::json!({ "repo": null, "has_stats_key": true }));
    assert!(!settings.body.contains(&key));
    assert_eq!(b.invoke("read_stats", serde_json::json!({})).json(), serde_json::json!({ "kind": "NoSite" }));
    let cleared = b.invoke("set_stats_key", serde_json::json!({ "key": "" }));
    assert_eq!(cleared.json(), serde_json::json!({ "repo": null, "has_stats_key": false }));
}
