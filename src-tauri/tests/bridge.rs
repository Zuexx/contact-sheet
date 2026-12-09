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
        let mut raw = String::new();
        s.read_to_string(&mut raw).unwrap();
        let (head, body) = raw.split_once("\r\n\r\n").unwrap_or((&raw, ""));
        let code = head.split(' ').nth(1).and_then(|c| c.parse().ok()).unwrap_or(0);
        Response { code, head: head.to_ascii_lowercase(), body: body.to_string() }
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
    assert_eq!(names, ["set_locale", "hello", "report_frontend_error"]);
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
