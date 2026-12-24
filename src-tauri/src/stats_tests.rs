use crate::stats::{Counts, Stats, StatsError, curl_args, curl_config, fetch, new_key, parse_reply};

const OK_BODY: &str = r#"{"photos":{"b2c3":{"views":12,"circles":3},"a1b2":{"views":1,"circles":0}}}"#;

fn reply(body: &str, status: u16) -> Vec<u8> {
    format!("{body}\n{status}").into_bytes()
}

#[test]
fn ok_reply_lists_every_photo_sorted_by_id() {
    let stats = parse_reply(true, &reply(OK_BODY, 200), "").expect("stats");
    assert_eq!(
        stats,
        Stats {
            photos: vec![
                Counts { id: "a1b2".to_string(), views: 1, circles: 0 },
                Counts { id: "b2c3".to_string(), views: 12, circles: 3 },
            ]
        }
    );
}

#[test]
fn status_codes_become_reasons() {
    assert_eq!(parse_reply(true, &reply(r#"{"error":"unauthorized"}"#, 401), ""), Err(StatsError::WrongKey));
    assert_eq!(parse_reply(true, &reply(r#"{"error":"not-configured"}"#, 503), ""), Err(StatsError::NotConfigured));
    assert_eq!(parse_reply(true, &reply(r#"{"error":"no-database"}"#, 503), ""), Err(StatsError::NoDatabase));
    assert_eq!(parse_reply(true, &reply(r#"{"error":"database"}"#, 503), ""), Err(StatsError::Server { status: 503 }));
    assert_eq!(parse_reply(true, &reply("<html>", 404), ""), Err(StatsError::Server { status: 404 }));
    assert_eq!(parse_reply(true, &reply("<html>", 500), ""), Err(StatsError::Server { status: 500 }));
}

#[test]
fn broken_replies_are_bad_replies() {
    assert_eq!(parse_reply(true, &reply("<html>", 200), ""), Err(StatsError::BadReply));
    assert_eq!(parse_reply(true, &reply(r#"{"photos":[]}"#, 200), ""), Err(StatsError::BadReply));
    assert_eq!(parse_reply(true, &reply(r#"{"photos":{"a":{"views":-1,"circles":0}}}"#, 200), ""), Err(StatsError::BadReply));
    assert_eq!(parse_reply(true, b"no status line", ""), Err(StatsError::BadReply));
}

#[test]
fn curl_failing_means_offline() {
    let err = parse_reply(false, &reply("", 0), "curl: (7) Failed to connect to zuexx.pages.dev port 443\n");
    assert_eq!(err, Err(StatsError::Offline { detail: "curl: (7) Failed to connect to zuexx.pages.dev port 443".to_string() }));
}

#[test]
fn the_key_goes_to_curl_on_stdin_never_in_argv() {
    let key = "Abc-_0123456789".repeat(3);
    let args = curl_args("https://zuexx.pages.dev/api/stats/");
    assert!(args.iter().all(|a| !a.contains(&key)), "{args:?}");
    assert!(args.windows(2).any(|w| w[0] == "-K" && w[1] == "-"), "{args:?}");
    assert!(!args.iter().any(|a| a == "-f"), "{args:?}");
    assert_eq!(args.last().map(String::as_str), Some("https://zuexx.pages.dev/api/stats/"));
    assert_eq!(curl_config(&key), format!("header = \"Authorization: Bearer {key}\"\n"));
    assert_eq!(curl_config(r#"a"b\c"#), "header = \"Authorization: Bearer a\\\"b\\\\c\"\n");
}

#[test]
fn a_site_without_an_https_url_is_no_site() {
    let dir = tempfile::tempdir().expect("tempdir");
    assert_eq!(fetch(dir.path(), "k"), Err(StatsError::NoSite));
    std::fs::create_dir_all(dir.path().join("site/src/data")).expect("mkdir");
    std::fs::write(dir.path().join("site/src/data/site.json"), r#"{ "url": "http://zuexx.pages.dev" }"#).expect("write");
    assert_eq!(fetch(dir.path(), "k"), Err(StatsError::NoSite));
}

#[test]
fn new_keys_are_43_url_safe_characters_and_differ() {
    let a = new_key().expect("key");
    let b = new_key().expect("key");
    assert_eq!(a.len(), 43);
    assert!(a.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_'), "{a}");
    assert_ne!(a, b);
}
