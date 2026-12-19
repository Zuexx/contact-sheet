use std::fs;
use std::io;
use std::path::Path;
use std::process::Command;

use tempfile::TempDir;

use super::process::Processed;
use super::record::PhotoRecord;
use super::render::{Render, RenderTool};
use super::series::{self, RenameStep, Series, SeriesError};
use super::store::{RepoPaths, Write, clean_leftovers, commit_photo};

const RENDER: &str = "3f2b8c1e-9a4d-4e7f-8b21-6c0d5e9a1f47";
const OTHER: &str = "a1b2c3d4-e5f6-4789-8abc-def012345678";
const CAMERA: &str = "0b7c4d2a-1e3f-4a5b-9c6d-7e8f9a0b1c2d";

struct Repo {
    _dir: TempDir,
    paths: RepoPaths,
}

fn repo() -> Repo {
    let dir = tempfile::tempdir().expect("tempdir");
    for sub in ["site/src/data/photos", "site/public/photos", "site/src/content/posts"] {
        fs::create_dir_all(dir.path().join(sub)).expect("mkdir");
    }
    let paths = RepoPaths::new(dir.path().to_path_buf());
    Repo { _dir: dir, paths }
}

fn webp() -> Vec<u8> {
    let pixels: Vec<u8> = std::iter::repeat_n([10u8, 20, 30], 16).flatten().collect();
    webp::Encoder::from_rgb(&pixels, 4, 4).encode(82.0).to_vec()
}

fn record(id: &str, render: bool) -> PhotoRecord {
    PhotoRecord {
        id: id.to_string(),
        file: format!("{id}.png"),
        taken: "2024-05-01T09:30:00".to_string(),
        width: 4,
        height: 4,
        sizes: vec![640],
        placeholder: "data:image/webp;base64,AAAA".to_string(),
        color: "rgb(10 20 30)".to_string(),
        make: "ComfyUI".to_string(),
        model: String::new(),
        lens: None,
        focal: None,
        focal35: None,
        aperture: None,
        shutter: None,
        iso: None,
        ev: None,
        title: "標題".to_string(),
        caption: String::new(),
        render: render.then(|| Render { tool: RenderTool::ComfyUI, prompt: "塔".to_string() }),
        focus: None,
        series: None,
    }
}

fn add(r: &Repo, id: &str, render: bool, series: Option<&str>) {
    let p = Processed { record: record(id, render), images: vec![(640, webp())] };
    commit_photo(&r.paths, p, Write::New, series).expect("commit");
}

fn json(r: &Repo, id: &str) -> String {
    fs::read_to_string(r.paths.data_dir().join(format!("{id}.json"))).expect("json")
}

fn parsed(r: &Repo, id: &str) -> PhotoRecord {
    serde_json::from_str(&json(r, id)).expect("parse")
}

fn list_bytes(r: &Repo) -> Option<String> {
    fs::read_to_string(r.paths.series_json()).ok()
}

fn slugs(list: &[Series]) -> Vec<&str> {
    list.iter().map(|s| s.slug.as_str()).collect()
}

fn taiwan(r: &Repo) {
    series::create(&r.paths, "taiwan", "台灣各縣市").expect("create");
}

fn set_cover_raw(r: &Repo, slug: &str, id: &str) {
    let mut list = series::read(&r.paths).expect("read");
    list.iter_mut().find(|s| s.slug == slug).expect("slug").cover = Some(id.to_string());
    fs::write(r.paths.series_json(), serde_json::to_string_pretty(&list).expect("json") + "\n").expect("write");
}

fn without_series_line(text: &str) -> String {
    text.lines().filter(|l| !l.contains("\"series\"")).map(|l| l.trim_end_matches(',')).collect::<Vec<_>>().join("\n")
}

#[test]
fn create_writes_exactly_the_example_bytes_and_makes_the_file() {
    let r = repo();
    assert_eq!(list_bytes(&r), None);
    let list = series::create(&r.paths, "taiwan", "  台灣各縣市 ").expect("create");
    assert_eq!(slugs(&list), ["taiwan"]);
    assert_eq!(list_bytes(&r).as_deref(), Some("[\n  {\n    \"slug\": \"taiwan\",\n    \"name\": \"台灣各縣市\"\n  }\n]\n"));
}

#[test]
fn create_refuses_bad_reserved_taken_and_blank_and_leaves_the_file() {
    let r = repo();
    taiwan(&r);
    let before = list_bytes(&r);
    for (slug, name, err) in [
        ("Taiwan", "x", SeriesError::BadSlug),
        ("a--b", "x", SeriesError::BadSlug),
        ("-a", "x", SeriesError::BadSlug),
        ("", "x", SeriesError::BadSlug),
        ("a b", "x", SeriesError::BadSlug),
        ("unknown", "x", SeriesError::Reserved),
        ("taiwan", "x", SeriesError::Taken),
        ("tokyo", "  ", SeriesError::EmptyName),
    ] {
        assert_eq!(series::create(&r.paths, slug, name), Err(err), "{slug:?}");
    }
    let long = "a".repeat(crate::posts::MAX_SLUG_LEN + 1);
    assert_eq!(series::create(&r.paths, &long, "x"), Err(SeriesError::BadSlug));
    assert_eq!(list_bytes(&r), before);
}

#[test]
fn a_crlf_series_file_stays_crlf() {
    let r = repo();
    fs::write(r.paths.series_json(), "[\r\n  {\r\n    \"slug\": \"taiwan\",\r\n    \"name\": \"台灣\"\r\n  }\r\n]\r\n").expect("write");
    series::create(&r.paths, "tokyo", "東京").expect("create");
    let text = list_bytes(&r).expect("file");
    assert!(text.starts_with("[\r\n  {\r\n    \"slug\": \"taiwan\""), "{text:?}");
    assert!(!text.replace("\r\n", "").contains('\n'), "{text:?}");
}

#[test]
fn rename_with_the_same_slug_only_changes_the_name() {
    let r = repo();
    taiwan(&r);
    add(&r, RENDER, true, Some("taiwan"));
    let photo = json(&r, RENDER);
    let list = series::rename(&r.paths, "taiwan", " 台灣 ", "taiwan").expect("rename");
    assert_eq!(list, [Series { slug: "taiwan".into(), name: "台灣".into(), cover: None }]);
    assert_eq!(json(&r, RENDER), photo);
}

#[test]
fn rename_moves_photos_and_cover_and_touches_nothing_else() {
    let r = repo();
    taiwan(&r);
    series::create(&r.paths, "tokyo", "東京").expect("tokyo");
    add(&r, RENDER, true, Some("taiwan"));
    add(&r, OTHER, true, Some("tokyo"));
    add(&r, CAMERA, false, None);
    set_cover_raw(&r, "taiwan", RENDER);
    let before = json(&r, RENDER);
    let other = json(&r, OTHER);
    let camera = json(&r, CAMERA);

    let list = series::rename(&r.paths, "taiwan", "台灣", "formosa").expect("rename");

    assert_eq!(slugs(&list), ["formosa", "tokyo"]);
    assert_eq!(list[0].cover.as_deref(), Some(RENDER));
    let after = json(&r, RENDER);
    assert!(after.contains("\"series\": \"formosa\""), "{after}");
    assert_eq!(without_series_line(&after), without_series_line(&before));
    assert_eq!(after.lines().count(), before.lines().count());
    assert_eq!(json(&r, OTHER), other);
    assert_eq!(json(&r, CAMERA), camera);
}

#[test]
fn rename_refuses_bad_missing_and_taken_slugs() {
    let r = repo();
    taiwan(&r);
    series::create(&r.paths, "tokyo", "東京").expect("tokyo");
    let before = list_bytes(&r);
    assert_eq!(series::rename(&r.paths, "taiwan", "x", "Bad"), Err(SeriesError::BadSlug));
    assert_eq!(series::rename(&r.paths, "taiwan", "x", "unknown"), Err(SeriesError::Reserved));
    assert_eq!(series::rename(&r.paths, "taiwan", "x", "tokyo"), Err(SeriesError::Taken));
    assert_eq!(series::rename(&r.paths, "taiwan", " ", "taiwan"), Err(SeriesError::EmptyName));
    assert_eq!(series::rename(&r.paths, "nope", "x", "nope2"), Err(SeriesError::NotFound { slug: "nope".into() }));
    assert_eq!(list_bytes(&r), before);
}

#[test]
fn a_rename_that_fails_midway_leaves_both_slugs_and_every_photo_valid() {
    for step in [RenameStep::Added, RenameStep::PhotosMoved] {
        let r = repo();
        taiwan(&r);
        set_cover_raw(&r, "taiwan", RENDER);
        add(&r, RENDER, true, Some("taiwan"));
        add(&r, OTHER, true, Some("taiwan"));
        let err = series::rename_with(&r.paths, "taiwan", "台灣", "formosa", &mut |s| {
            if s == step { Err(io::Error::other("crash")) } else { Ok(()) }
        });
        assert!(matches!(err, Err(SeriesError::Store { .. })), "{step:?}: {err:?}");
        let list = series::read(&r.paths).expect("read");
        assert_eq!(slugs(&list), ["taiwan", "formosa"], "{step:?}");
        assert!(list.iter().all(|s| s.cover.as_deref() == Some(RENDER)), "{step:?}");
        for id in [RENDER, OTHER] {
            let slug = parsed(&r, id).series.expect("series");
            assert!(slugs(&list).contains(&slug.as_str()), "{step:?}: {slug}");
        }
    }
}

fn git(dir: &Path, args: &[&str]) {
    let out = Command::new("git").args(args).current_dir(dir).output().expect("git");
    assert!(out.status.success(), "git {args:?}: {}", String::from_utf8_lossy(&out.stderr));
}

fn publish_with_origin(r: &Repo) -> TempDir {
    let root = r.paths.root();
    git(root, &["init", "-q", "-b", "main"]);
    git(root, &["config", "user.name", "test"]);
    git(root, &["config", "user.email", "test@example.invalid"]);
    git(root, &["config", "commit.gpgsign", "false"]);
    git(root, &["config", "core.autocrlf", "false"]);
    let origin = tempfile::tempdir().expect("origin");
    git(origin.path(), &["init", "-q", "--bare", "-b", "main"]);
    git(root, &["add", "-A"]);
    git(root, &["commit", "-q", "--allow-empty", "-m", "publish"]);
    git(root, &["remote", "add", "origin", origin.path().to_str().expect("utf8")]);
    git(root, &["push", "-q", "origin", "main"]);
    git(root, &["fetch", "-q", "origin"]);
    origin
}

#[test]
fn published_is_empty_without_origin_without_the_file_or_with_a_broken_file() {
    let r = repo();
    taiwan(&r);
    assert!(series::published(r.paths.root()).is_empty());

    let r = repo();
    fs::write(r.paths.root().join("readme"), "x").expect("write");
    let _origin = publish_with_origin(&r);
    assert!(series::published(r.paths.root()).is_empty());

    let r = repo();
    fs::write(r.paths.series_json(), "[{\"slug\":").expect("write");
    let _origin = publish_with_origin(&r);
    assert!(series::published(r.paths.root()).is_empty());
}

#[test]
fn published_lists_the_slugs_on_origin_main_even_with_crlf() {
    let r = repo();
    fs::write(r.paths.series_json(), "[\r\n  { \"slug\": \"taiwan\", \"name\": \"台灣\" }\r\n]\r\n").expect("write");
    let _origin = publish_with_origin(&r);
    series::create(&r.paths, "tokyo", "東京").expect("local only");
    assert_eq!(series::published(r.paths.root()), ["taiwan"]);
}

#[test]
fn a_published_slug_is_locked_but_its_name_can_change() {
    let r = repo();
    taiwan(&r);
    add(&r, RENDER, true, Some("taiwan"));
    let _origin = publish_with_origin(&r);
    let before = list_bytes(&r);
    assert_eq!(series::rename(&r.paths, "taiwan", "台灣", "formosa"), Err(SeriesError::Locked));
    assert_eq!(list_bytes(&r), before);
    assert_eq!(parsed(&r, RENDER).series.as_deref(), Some("taiwan"));
    let list = series::rename(&r.paths, "taiwan", "台灣", "taiwan").expect("name");
    assert_eq!(list[0].name, "台灣");
}

#[test]
fn assign_refuses_camera_photos_and_missing_slugs() {
    let r = repo();
    taiwan(&r);
    add(&r, CAMERA, false, None);
    add(&r, RENDER, true, None);
    let camera = json(&r, CAMERA);
    assert_eq!(series::assign(&r.paths, CAMERA, Some("taiwan")), Err(SeriesError::NotRender));
    assert_eq!(json(&r, CAMERA), camera);
    let render = json(&r, RENDER);
    assert_eq!(series::assign(&r.paths, RENDER, Some("nope")), Err(SeriesError::NotFound { slug: "nope".into() }));
    assert_eq!(json(&r, RENDER), render);
}

#[test]
fn assign_sets_and_clears_only_the_series_line() {
    let r = repo();
    taiwan(&r);
    add(&r, RENDER, true, None);
    let before = json(&r, RENDER);
    let done = series::assign(&r.paths, RENDER, Some("taiwan")).expect("assign");
    assert_eq!(done.record.series.as_deref(), Some("taiwan"));
    let tagged = json(&r, RENDER);
    assert_eq!(without_series_line(&tagged), without_series_line(&before));
    series::assign(&r.paths, RENDER, None).expect("clear");
    assert_eq!(json(&r, RENDER), before);
}

#[test]
fn moving_the_cover_photo_out_clears_only_that_cover() {
    let r = repo();
    taiwan(&r);
    series::create(&r.paths, "tokyo", "東京").expect("tokyo");
    add(&r, RENDER, true, Some("taiwan"));
    add(&r, OTHER, true, Some("tokyo"));
    set_cover_raw(&r, "taiwan", RENDER);
    set_cover_raw(&r, "tokyo", OTHER);
    let done = series::assign(&r.paths, RENDER, Some("tokyo")).expect("move");
    assert_eq!(done.series[0].cover, None);
    assert_eq!(done.series[1].cover.as_deref(), Some(OTHER));
    assert_eq!(series::read(&r.paths).expect("read"), done.series);

    set_cover_raw(&r, "tokyo", RENDER);
    series::assign(&r.paths, RENDER, Some("tokyo")).expect("same");
    assert_eq!(series::read(&r.paths).expect("read")[1].cover.as_deref(), Some(RENDER));
}

#[test]
fn set_cover_needs_a_photo_in_that_series() {
    let r = repo();
    taiwan(&r);
    add(&r, RENDER, true, Some("taiwan"));
    add(&r, OTHER, true, None);
    let list = series::set_cover(&r.paths, "taiwan", Some(RENDER)).expect("cover");
    assert_eq!(list[0].cover.as_deref(), Some(RENDER));
    assert_eq!(series::set_cover(&r.paths, "taiwan", Some(OTHER)), Err(SeriesError::NotInSeries));
    assert_eq!(series::set_cover(&r.paths, "unknown", None), Err(SeriesError::NotFound { slug: "unknown".into() }));
    assert_eq!(series::set_cover(&r.paths, "nope", None), Err(SeriesError::NotFound { slug: "nope".into() }));
    assert_eq!(series::read(&r.paths).expect("read")[0].cover.as_deref(), Some(RENDER));
    let list = series::set_cover(&r.paths, "taiwan", None).expect("clear");
    assert_eq!(list[0].cover, None);
    assert_eq!(list_bytes(&r).as_deref(), Some("[\n  {\n    \"slug\": \"taiwan\",\n    \"name\": \"台灣各縣市\"\n  }\n]\n"));
}

#[test]
fn removing_the_cover_photo_clears_the_cover() {
    let r = repo();
    taiwan(&r);
    add(&r, RENDER, true, Some("taiwan"));
    set_cover_raw(&r, "taiwan", RENDER);
    super::store::remove_photo(&r.paths, RENDER).expect("remove");
    assert_eq!(series::read(&r.paths).expect("read")[0].cover, None);
}

#[test]
fn a_blocked_remove_leaves_the_series_file_alone() {
    let r = repo();
    taiwan(&r);
    add(&r, RENDER, true, Some("taiwan"));
    set_cover_raw(&r, "taiwan", RENDER);
    fs::write(r.paths.posts_dir().join("a.md"), format!("![](photo:{RENDER})\n")).expect("post");
    let before = list_bytes(&r);
    assert!(super::store::remove_photo(&r.paths, RENDER).is_err());
    assert_eq!(list_bytes(&r), before);
}

#[test]
fn replace_keeps_the_series_unless_one_is_given() {
    let r = repo();
    taiwan(&r);
    series::create(&r.paths, "tokyo", "東京").expect("tokyo");
    add(&r, RENDER, true, Some("taiwan"));
    let again = Processed { record: record(RENDER, true), images: vec![(640, webp())] };
    assert_eq!(commit_photo(&r.paths, again, Write::Replace, None).expect("replace").series.as_deref(), Some("taiwan"));
    let again = Processed { record: record(RENDER, true), images: vec![(640, webp())] };
    assert_eq!(commit_photo(&r.paths, again, Write::Replace, Some("tokyo")).expect("replace").series.as_deref(), Some("tokyo"));
    assert_eq!(parsed(&r, RENDER).series.as_deref(), Some("tokyo"));
}

#[test]
fn commit_ignores_the_series_for_camera_photos_and_refuses_a_missing_one() {
    let r = repo();
    taiwan(&r);
    add(&r, CAMERA, false, Some("taiwan"));
    assert_eq!(parsed(&r, CAMERA).series, None);
    let p = Processed { record: record(RENDER, true), images: vec![(640, webp())] };
    assert!(commit_photo(&r.paths, p, Write::New, Some("nope")).is_err());
    assert!(!r.paths.data_dir().join(format!("{RENDER}.json")).exists());
}

#[test]
fn clean_leftovers_removes_an_unfinished_series_write() {
    let r = repo();
    taiwan(&r);
    let before = list_bytes(&r);
    fs::write(r.paths.series_tmp(), "[").expect("tmp");
    assert!(clean_leftovers(&r.paths).expect("clean") >= 1);
    assert!(!r.paths.series_tmp().exists());
    assert_eq!(list_bytes(&r), before);
}

#[test]
fn assign_and_create_from_two_threads_both_land() {
    for round in 0..20 {
        let r = repo();
        taiwan(&r);
        add(&r, RENDER, true, None);
        let paths = r.paths.clone();
        let creator = std::thread::spawn(move || series::create(&paths, &format!("s{round}"), "x"));
        series::assign(&r.paths, RENDER, Some("taiwan")).expect("assign");
        creator.join().expect("join").expect("create");
        assert_eq!(slugs(&series::read(&r.paths).expect("read")), ["taiwan", &format!("s{round}")]);
        assert_eq!(parsed(&r, RENDER).series.as_deref(), Some("taiwan"));
    }
}

#[test]
fn names_are_trimmed_like_the_site_so_a_byte_order_mark_alone_is_empty() {
    let r = repo();
    taiwan(&r);
    let before = list_bytes(&r);
    assert_eq!(series::create(&r.paths, "bom", "\u{FEFF}"), Err(SeriesError::EmptyName));
    assert_eq!(series::create(&r.paths, "bom", " \u{FEFF}\u{3000}"), Err(SeriesError::EmptyName));
    assert_eq!(series::rename(&r.paths, "taiwan", "\u{FEFF}\u{FEFF}", "taiwan"), Err(SeriesError::EmptyName));
    assert_eq!(list_bytes(&r), before);
    let list = series::create(&r.paths, "tokyo", "\u{FEFF} 東京\u{FEFF}").expect("create");
    assert_eq!(list[1].name, "東京");
}

#[test]
fn a_broken_series_file_is_named_in_the_error() {
    let r = repo();
    fs::write(r.paths.series_json(), "<<<<<<< HEAD\n[]\n=======\n[]\n>>>>>>> x\n").expect("write");
    let message = series::read(&r.paths).expect_err("broken").to_string();
    assert!(message.contains("series.json"), "{message}");
    assert!(!message.contains("照片 JSON"), "{message}");
    let Err(SeriesError::Store { message }) = series::create(&r.paths, "tokyo", "東京") else { panic!("create") };
    assert!(message.contains("series.json"), "{message}");
}

#[test]
fn replace_into_another_series_drops_the_old_cover() {
    let r = repo();
    taiwan(&r);
    series::create(&r.paths, "tokyo", "東京").expect("tokyo");
    add(&r, RENDER, true, Some("taiwan"));
    set_cover_raw(&r, "taiwan", RENDER);
    let again = Processed { record: record(RENDER, true), images: vec![(640, webp())] };
    commit_photo(&r.paths, again, Write::Replace, Some("tokyo")).expect("replace");
    let list = series::read(&r.paths).expect("read");
    assert_eq!((list[0].cover.as_deref(), list[1].cover.as_deref()), (None, None));
}

#[test]
fn replace_into_the_same_series_keeps_its_cover() {
    let r = repo();
    taiwan(&r);
    add(&r, RENDER, true, Some("taiwan"));
    set_cover_raw(&r, "taiwan", RENDER);
    for series in [None, Some("taiwan")] {
        let again = Processed { record: record(RENDER, true), images: vec![(640, webp())] };
        commit_photo(&r.paths, again, Write::Replace, series).expect("replace");
        assert_eq!(series::read(&r.paths).expect("read")[0].cover.as_deref(), Some(RENDER), "{series:?}");
    }
}

fn crash_at(step: RenameStep) -> impl FnMut(RenameStep) -> io::Result<()> {
    move |s| if s == step { Err(io::Error::other("crash")) } else { Ok(()) }
}

fn two_in_taiwan_with_cover(r: &Repo) {
    taiwan(r);
    series::create(&r.paths, "tokyo", "東京").expect("tokyo");
    add(r, RENDER, true, Some("taiwan"));
    add(r, OTHER, true, Some("taiwan"));
    set_cover_raw(r, "taiwan", RENDER);
}

fn assert_fully_renamed(r: &Repo, step: RenameStep) {
    let list = series::read(&r.paths).expect("read");
    assert_eq!(
        list,
        [
            Series { slug: "formosa".into(), name: "福爾摩沙".into(), cover: Some(RENDER.into()) },
            Series { slug: "tokyo".into(), name: "東京".into(), cover: None },
        ],
        "{step:?}"
    );
    for id in [RENDER, OTHER] {
        assert_eq!(parsed(r, id).series.as_deref(), Some("formosa"), "{step:?}");
    }
    assert!(!r.paths.series_move().exists(), "{step:?}");
}

const EVERY_STEP: [RenameStep; 4] = [RenameStep::Marked, RenameStep::Added, RenameStep::PhotosMoved, RenameStep::Removed];

#[test]
fn opening_the_repo_finishes_a_rename_cut_off_at_any_step() {
    for step in EVERY_STEP {
        let r = repo();
        two_in_taiwan_with_cover(&r);
        assert!(series::rename_with(&r.paths, "taiwan", "福爾摩沙", "formosa", &mut crash_at(step)).is_err());
        assert_eq!(clean_leftovers(&r.paths).expect("clean"), 1, "{step:?}");
        assert_fully_renamed(&r, step);
        assert_eq!(clean_leftovers(&r.paths).expect("again"), 0, "{step:?}");
    }
}

#[test]
fn trying_the_same_rename_again_finishes_it_instead_of_saying_taken() {
    for step in EVERY_STEP {
        let r = repo();
        two_in_taiwan_with_cover(&r);
        assert!(series::rename_with(&r.paths, "taiwan", "舊名", "formosa", &mut crash_at(step)).is_err());
        let list = series::rename(&r.paths, "taiwan", "福爾摩沙", "formosa").expect("retry");
        assert_eq!(slugs(&list), ["formosa", "tokyo"], "{step:?}");
        assert_fully_renamed(&r, step);
    }
}

#[test]
fn another_rename_first_finishes_the_cut_off_one() {
    let r = repo();
    two_in_taiwan_with_cover(&r);
    assert!(series::rename_with(&r.paths, "taiwan", "福爾摩沙", "formosa", &mut crash_at(RenameStep::Added)).is_err());
    let list = series::rename(&r.paths, "tokyo", "江戶", "edo").expect("edo");
    assert_eq!(slugs(&list), ["formosa", "edo"]);
    for id in [RENDER, OTHER] {
        assert_eq!(parsed(&r, id).series.as_deref(), Some("formosa"));
    }
    assert!(!r.paths.series_move().exists());
}

#[test]
fn a_torn_rename_note_is_dropped_and_changes_nothing() {
    let r = repo();
    two_in_taiwan_with_cover(&r);
    let before = list_bytes(&r);
    let photo = json(&r, RENDER);
    for torn in ["{\"from\":\"tai", "{\"from\":\"taiwan\",\"to\":\"Bad Slug\",\"name\":\"x\"}"] {
        fs::write(r.paths.series_move(), torn).expect("note");
        assert_eq!(clean_leftovers(&r.paths).expect("clean"), 1, "{torn}");
        assert!(!r.paths.series_move().exists());
        assert_eq!(list_bytes(&r), before);
        assert_eq!(json(&r, RENDER), photo);
    }
}
