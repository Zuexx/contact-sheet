use std::io;
use std::path::{Path, PathBuf};

use tempfile::TempDir;

use super::process::Processed;
use super::record::{Focus, PhotoRecord};
use super::render::{Render, RenderTool};
use super::store::{
    PhotoId, RemoveError, RepoPaths, Step, StoreError, Write, album, clean_leftovers, commit_photo, commit_photo_with,
    image_bytes, imported, mentions, remove_photo, update_focus, update_text,
};

const ID: &str = "3f2b8c1e-9a4d-4e7f-8b21-6c0d5e9a1f47";
const OLDER: &str = "0b7c4d2a-1e3f-4a5b-9c6d-7e8f9a0b1c2d";
const BROKEN: &str = "5d6e7f80-91a2-4b3c-8d4e-5f60718293a4";
const OTHER: &str = "a1b2c3d4-e5f6-4789-8abc-def012345678";

struct Repo {
    _dir: TempDir,
    paths: RepoPaths,
}

fn repo() -> Repo {
    let dir = tempfile::tempdir().expect("tempdir");
    for sub in ["site/src/data/photos", "site/public/photos", "site/src/content/posts"] {
        std::fs::create_dir_all(dir.path().join(sub)).expect("mkdir");
    }
    let paths = RepoPaths::new(dir.path().to_path_buf());
    Repo { _dir: dir, paths }
}

fn webp(rgb: [u8; 3]) -> Vec<u8> {
    let pixels: Vec<u8> = std::iter::repeat_n(rgb, 16).flatten().collect();
    webp::Encoder::from_rgb(&pixels, 4, 4).encode(82.0).to_vec()
}

fn record(id: &str) -> PhotoRecord {
    PhotoRecord {
        id: id.to_string(),
        file: "DSC_0012.JPG".to_string(),
        taken: "2024-05-01T09:30:00".to_string(),
        width: 4,
        height: 4,
        sizes: vec![640],
        placeholder: "data:image/webp;base64,AAAA".to_string(),
        color: "rgb(10 20 30)".to_string(),
        make: "RICOH IMAGING COMPANY, LTD.".to_string(),
        model: "RICOH GR III".to_string(),
        lens: None,
        focal: Some(18.3),
        focal35: Some(28),
        aperture: Some(2.8),
        shutter: Some("1/250".to_string()),
        iso: Some(200),
        ev: Some(-0.3),
        title: String::new(),
        caption: String::new(),
        render: None,
        focus: None,
        series: None,
    }
}

fn processed(id: &str, rgb: [u8; 3]) -> Processed {
    Processed { record: record(id), images: vec![(640, webp(rgb))] }
}

fn image_dir(r: &Repo, id: &str) -> PathBuf {
    r.paths.images_dir().join(id)
}

fn json_path(r: &Repo, id: &str) -> PathBuf {
    r.paths.data_dir().join(format!("{id}.json"))
}

fn read_json(r: &Repo, id: &str) -> PhotoRecord {
    serde_json::from_str(&std::fs::read_to_string(json_path(r, id)).expect("read json")).expect("parse json")
}

fn entries(dir: &Path) -> Vec<String> {
    let mut names: Vec<String> = std::fs::read_dir(dir)
        .expect("read dir")
        .map(|e| e.expect("entry").file_name().to_string_lossy().into_owned())
        .collect();
    names.sort();
    names
}

fn snapshot(r: &Repo) -> (Vec<String>, Vec<String>, Option<Vec<u8>>, Option<String>) {
    let image = std::fs::read(image_dir(r, ID).join("640.webp")).ok();
    let json = std::fs::read_to_string(json_path(r, ID)).ok();
    (entries(&r.paths.images_dir()), entries(&r.paths.data_dir()), image, json)
}

fn existing(r: &Repo) {
    let mut p = processed(ID, [200, 0, 0]);
    p.record.title = "舊標題".to_string();
    p.record.caption = "舊說明".to_string();
    commit_photo(&r.paths, p, Write::New, None).expect("first commit");
}

const STEPS: [Step; 4] = [Step::ImagesWritten, Step::Verified, Step::JsonStaged, Step::Swapped];

fn fail_at(step: Step) -> impl FnMut(Step) -> io::Result<()> {
    move |s| if s == step { Err(io::Error::other("injected")) } else { Ok(()) }
}

fn crash_at(r: &Repo, mode: Write, step: Step) {
    let paths = r.paths.clone();
    let crashed = std::panic::catch_unwind(move || {
        let _ = commit_photo_with(&paths, processed(ID, [0, 0, 200]), mode, None, &mut |s| {
            assert!(s != step, "simulated crash");
            Ok(())
        });
    });
    assert!(crashed.is_err(), "commit should have crashed at {step:?}");
}

#[test]
fn new_photo_writes_images_and_json() {
    let r = repo();
    let saved = commit_photo(&r.paths, processed(ID, [200, 0, 0]), Write::New, None).expect("commit");
    assert_eq!(saved.id, ID);
    assert_eq!(std::fs::read(image_dir(&r, ID).join("640.webp")).expect("image"), webp([200, 0, 0]));
    assert_eq!(read_json(&r, ID), record(ID));
    assert_eq!(entries(&r.paths.images_dir()), vec![ID.to_string()]);
    assert_eq!(entries(&r.paths.data_dir()), vec![format!("{ID}.json")]);
}

#[test]
fn json_is_pretty_with_trailing_newline_like_photos_mjs() {
    let r = repo();
    commit_photo(&r.paths, processed(ID, [200, 0, 0]), Write::New, None).expect("commit");
    let text = std::fs::read_to_string(json_path(&r, ID)).expect("json");
    assert!(text.starts_with(&format!("{{\n  \"id\": \"{ID}\",\n  \"file\"")), "{text}");
    assert!(text.ends_with("}\n"));
}

#[test]
fn new_refuses_to_overwrite_existing_photo() {
    let r = repo();
    existing(&r);
    let before = snapshot(&r);
    let err = commit_photo(&r.paths, processed(ID, [0, 0, 200]), Write::New, None).expect_err("must refuse");
    assert!(matches!(err, StoreError::Exists(_)), "{err:?}");
    assert_eq!(snapshot(&r), before);
}

#[test]
fn replace_keeps_title_and_caption() {
    let r = repo();
    existing(&r);
    let saved = commit_photo(&r.paths, processed(ID, [0, 0, 200]), Write::Replace, None).expect("replace");
    assert_eq!(saved.title, "舊標題");
    assert_eq!(saved.caption, "舊說明");
    assert_eq!(read_json(&r, ID).title, "舊標題");
    assert_eq!(std::fs::read(image_dir(&r, ID).join("640.webp")).expect("image"), webp([0, 0, 200]));
    assert_eq!(entries(&r.paths.images_dir()), vec![ID.to_string()]);
}

#[test]
fn imported_photos_are_found_by_time_name_and_camera() {
    let r = repo();
    existing(&r);
    let mut other = processed(OTHER, [1, 2, 3]);
    other.record.file = "貓.jpg".to_string();
    commit_photo(&r.paths, other, Write::New, None).expect("other");
    std::fs::write(json_path(&r, BROKEN), "{ not json").expect("broken");
    std::fs::write(r.paths.data_dir().join(".gitkeep"), "").expect("gitkeep");

    let found = imported(&r.paths).expect("imported");
    assert_eq!(found.len(), 2);
    let mut lower = record(ID);
    lower.file = "dsc_0012.jpg".to_string();
    assert_eq!(found.get(&lower.origin()).map(|i| i.id.as_str()), Some(ID));
    let mut cat = record(OTHER);
    cat.file = "貓.jpg".to_string();
    assert_eq!(found.get(&cat.origin()).map(|i| i.id.as_str()), Some(OTHER));
    let mut moved = record(ID);
    moved.taken = "2024-05-01T09:30:01".to_string();
    assert!(!found.contains_key(&moved.origin()));
}

#[test]
fn nothing_imported_when_the_data_folder_is_missing() {
    let r = repo();
    std::fs::remove_dir(r.paths.data_dir()).expect("rmdir");
    assert!(imported(&r.paths).expect("imported").is_empty());
}

#[test]
fn replace_drops_sizes_the_new_photo_does_not_have() {
    let r = repo();
    let mut big = processed(ID, [200, 0, 0]);
    big.images.push((1280, webp([200, 0, 0])));
    commit_photo(&r.paths, big, Write::New, None).expect("commit");
    commit_photo(&r.paths, processed(ID, [0, 0, 200]), Write::Replace, None).expect("replace");
    assert_eq!(entries(&image_dir(&r, ID)), vec!["640.webp".to_string()]);
}

#[test]
fn image_with_metadata_is_rejected_and_nothing_is_left() {
    let r = repo();
    let mut p = processed(ID, [200, 0, 0]);
    let mut tagged = p.images[0].1.clone();
    tagged.extend_from_slice(b"EXIF\x04\x00\x00\x00GPS!");
    let riff_len = u32::try_from(tagged.len() - 8).expect("len");
    tagged[4..8].copy_from_slice(&riff_len.to_le_bytes());
    p.images[0].1 = tagged;
    let err = commit_photo(&r.paths, p, Write::New, None).expect_err("must reject");
    assert!(matches!(err, StoreError::Metadata(640)), "{err:?}");
    assert!(entries(&r.paths.images_dir()).is_empty());
    assert!(entries(&r.paths.data_dir()).is_empty());
}

#[test]
fn failure_at_any_step_of_new_leaves_nothing() {
    for step in STEPS {
        let r = repo();
        let err = commit_photo_with(&r.paths, processed(ID, [200, 0, 0]), Write::New, None, &mut fail_at(step));
        assert!(err.is_err(), "{step:?}");
        assert!(entries(&r.paths.images_dir()).is_empty(), "{step:?}");
        assert!(entries(&r.paths.data_dir()).is_empty(), "{step:?}");
    }
}

#[test]
fn failure_at_any_step_of_replace_keeps_the_old_photo() {
    for step in STEPS {
        let r = repo();
        existing(&r);
        let before = snapshot(&r);
        let err = commit_photo_with(&r.paths, processed(ID, [0, 0, 200]), Write::Replace, None, &mut fail_at(step));
        assert!(err.is_err(), "{step:?}");
        assert_eq!(snapshot(&r), before, "{step:?}");
    }
}

#[test]
fn failing_to_delete_the_old_copy_still_counts_as_replaced() {
    let r = repo();
    existing(&r);
    let saved = commit_photo_with(&r.paths, processed(ID, [0, 0, 200]), Write::Replace, None, &mut fail_at(Step::Committed))
        .expect("replace");
    assert_eq!(saved.title, "舊標題");
    assert_eq!(std::fs::read(image_dir(&r, ID).join("640.webp")).expect("image"), webp([0, 0, 200]));
    assert_eq!(clean_leftovers(&r.paths).expect("clean"), 1);
    assert_eq!(entries(&r.paths.images_dir()), vec![ID.to_string()]);
}

#[test]
fn crash_before_commit_of_new_is_cleaned_to_nothing() {
    for step in STEPS {
        let r = repo();
        crash_at(&r, Write::New, step);
        assert_eq!(clean_leftovers(&r.paths).expect("clean"), 1, "{step:?}");
        assert!(entries(&r.paths.images_dir()).is_empty(), "{step:?}");
        assert!(entries(&r.paths.data_dir()).is_empty(), "{step:?}");
    }
}

#[test]
fn crash_before_commit_of_replace_restores_the_old_photo() {
    for step in STEPS {
        let r = repo();
        existing(&r);
        let before = snapshot(&r);
        crash_at(&r, Write::Replace, step);
        assert_eq!(clean_leftovers(&r.paths).expect("clean"), 1, "{step:?}");
        assert_eq!(snapshot(&r), before, "{step:?}");
    }
}

#[test]
fn crash_after_commit_keeps_the_new_photo() {
    let r = repo();
    existing(&r);
    crash_at(&r, Write::Replace, Step::Committed);
    assert_eq!(clean_leftovers(&r.paths).expect("clean"), 1);
    assert_eq!(entries(&r.paths.images_dir()), vec![ID.to_string()]);
    assert_eq!(std::fs::read(image_dir(&r, ID).join("640.webp")).expect("image"), webp([0, 0, 200]));
    assert_eq!(read_json(&r, ID).title, "舊標題");
}

#[test]
fn clean_leftovers_is_a_no_op_on_a_clean_repo_and_can_run_twice() {
    let r = repo();
    existing(&r);
    crash_at(&r, Write::Replace, Step::Swapped);
    let before_clean = clean_leftovers(&r.paths).expect("clean");
    let after = snapshot(&r);
    assert_eq!(before_clean, 1);
    assert_eq!(clean_leftovers(&r.paths).expect("clean again"), 0);
    assert_eq!(snapshot(&r), after);
}

#[test]
fn commit_recovers_its_own_leftovers_first() {
    let r = repo();
    existing(&r);
    crash_at(&r, Write::Replace, Step::Swapped);
    let saved = commit_photo(&r.paths, processed(ID, [0, 200, 0]), Write::Replace, None).expect("replace after crash");
    assert_eq!(saved.title, "舊標題");
    assert_eq!(entries(&r.paths.images_dir()), vec![ID.to_string()]);
    assert_eq!(entries(&r.paths.data_dir()), vec![format!("{ID}.json")]);
}

#[test]
fn clean_leftovers_ignores_gitkeep_and_other_files() {
    let r = repo();
    std::fs::write(r.paths.images_dir().join(".gitkeep"), "").expect("gitkeep");
    std::fs::write(r.paths.data_dir().join(".gitkeep"), "").expect("gitkeep");
    existing(&r);
    assert_eq!(clean_leftovers(&r.paths).expect("clean"), 0);
    assert_eq!(entries(&r.paths.images_dir()), vec![".gitkeep".to_string(), ID.to_string()]);
}

#[test]
fn photo_id_rejects_anything_that_could_escape_the_folder() {
    assert!(PhotoId::parse(ID).is_some());
    let upper = ID.to_uppercase();
    let escaped = format!("../{ID}");
    let nested = format!("{ID}/a");
    let json = format!("{ID}.json");
    let braced = format!("{{{ID}}}");
    let simple = ID.replace('-', "");
    for bad in
        ["", "..", "20240501-093000-dsc0012", "20240501-093000-", &upper, &escaped, &nested, &json, &braced, &simple, &ID[1..]]
    {
        assert!(PhotoId::parse(bad).is_none(), "{bad}");
    }
}

#[test]
fn random_ids_are_valid_and_different() {
    let a = PhotoId::random();
    let b = PhotoId::random();
    assert_ne!(a, b);
    assert_eq!(PhotoId::parse(a.as_str()), Some(a));
}

#[test]
fn commit_rejects_a_record_with_a_bad_id() {
    let r = repo();
    let err = commit_photo(&r.paths, processed("../evil", [1, 2, 3]), Write::New, None).expect_err("bad id");
    assert!(matches!(err, StoreError::BadId(_)), "{err:?}");
    assert!(entries(&r.paths.images_dir()).is_empty());
}

#[test]
fn update_text_changes_only_title_and_caption() {
    let r = repo();
    let mut p = processed(ID, [200, 0, 0]);
    p.record.focal = Some(0.1 + 0.2);
    p.record.ev = Some(-1.0 / 3.0);
    commit_photo(&r.paths, p, Write::New, None).expect("commit");
    let before = std::fs::read_to_string(json_path(&r, ID)).expect("json");

    let saved = update_text(&r.paths, ID, "夜裡的 \"街\"", "第一行\n第二行").expect("update");

    let after = std::fs::read_to_string(json_path(&r, ID)).expect("json");
    let differing: Vec<(&str, &str)> = before.lines().zip(after.lines()).filter(|(a, b)| a != b).collect();
    assert_eq!(differing.len(), 2, "{differing:?}");
    assert!(differing.iter().all(|(a, _)| a.contains("\"title\"") || a.contains("\"caption\"")), "{differing:?}");
    assert_eq!(saved.title, "夜裡的 \"街\"");
    assert_eq!(read_json(&r, ID).caption, "第一行\n第二行");
    assert_eq!(entries(&r.paths.data_dir()), vec![format!("{ID}.json")]);
}

#[test]
fn update_text_of_missing_photo_is_not_found() {
    let r = repo();
    let err = update_text(&r.paths, ID, "a", "b").expect_err("missing");
    assert!(matches!(err, StoreError::NotFound(_)), "{err:?}");
    assert!(entries(&r.paths.data_dir()).is_empty());
}

#[test]
fn update_text_rejects_bad_id() {
    let r = repo();
    let err = update_text(&r.paths, "../../etc/x", "a", "b").expect_err("bad id");
    assert!(matches!(err, StoreError::BadId(_)), "{err:?}");
}

fn blocked_by(r: &Repo) -> Vec<String> {
    match remove_photo(&r.paths, ID) {
        Err(RemoveError::Blocked { posts }) => posts,
        other => panic!("expected Blocked, got {other:?}"),
    }
}

fn post(r: &Repo, name: &str, body: &str) {
    let path = r.paths.posts_dir().join(name);
    std::fs::create_dir_all(path.parent().expect("parent")).expect("mkdir");
    std::fs::write(path, body).expect("post");
}

#[test]
fn photo_used_in_a_post_body_cannot_be_removed() {
    let r = repo();
    existing(&r);
    post(&r, "tokyo.md", &format!("---\ntitle: 東京\n---\n\n![](photo:{ID})\n"));
    post(&r, "other.md", "---\ntitle: 別的\n---\n\n沒有照片\n");
    let before = snapshot(&r);
    assert_eq!(blocked_by(&r), vec!["tokyo.md".to_string()]);
    assert_eq!(snapshot(&r), before);
}

#[test]
fn photo_used_as_cover_cannot_be_removed() {
    let r = repo();
    existing(&r);
    post(&r, "2024/cover.md", &format!("---\ntitle: 封面\ncover: {ID}\n---\n\n內文\n"));
    assert_eq!(blocked_by(&r), vec!["2024/cover.md".to_string()]);
}

#[test]
fn photo_listed_in_photos_cannot_be_removed() {
    let r = repo();
    existing(&r);
    post(&r, "list.md", &format!("---\ntitle: 清單\nphotos:\n  - {OLDER}\n  - \"{ID}\"\n---\n"));
    post(&r, "list2.md", &format!("---\ntitle: 清單\nphotos: [{ID}]\n---\n"));
    assert_eq!(blocked_by(&r), vec!["list.md".to_string(), "list2.md".to_string()]);
}

#[derive(serde::Deserialize)]
struct MentionCase {
    text: String,
    id: String,
    expected: bool,
}

#[test]
fn mentions_follows_the_shared_cases() {
    let cases: Vec<MentionCase> =
        serde_json::from_str(include_str!("../../tests/fixtures/mentions.json")).expect("mentions.json");
    assert!(cases.len() >= 10);
    for case in cases {
        assert_eq!(mentions(&case.text, &case.id), case.expected, "{:?}", case.text);
    }
}

#[test]
fn a_longer_id_in_a_post_does_not_block_removal() {
    let r = repo();
    existing(&r);
    post(&r, "a.md", &format!("![](photo:{ID}2)\n![](photo:{ID}-b)\n![](photo:x{ID})\n"));
    remove_photo(&r.paths, ID).expect("not blocked by other ids");
}

#[test]
fn removing_an_unused_photo_deletes_its_folder_and_json_but_not_the_original() {
    let r = repo();
    let outside = tempfile::tempdir().expect("tempdir");
    let original = outside.path().join("DSC_0012.JPG");
    std::fs::write(&original, b"original bytes").expect("original");
    existing(&r);
    remove_photo(&r.paths, ID).expect("remove");
    assert!(entries(&r.paths.images_dir()).is_empty());
    assert!(entries(&r.paths.data_dir()).is_empty());
    assert_eq!(std::fs::read(&original).expect("original"), b"original bytes");
}

#[test]
fn removing_a_missing_photo_is_not_found() {
    let r = repo();
    assert!(matches!(remove_photo(&r.paths, ID), Err(RemoveError::Failed(StoreError::NotFound(_)))));
}

#[test]
fn removing_rejects_bad_id() {
    let r = repo();
    assert!(matches!(remove_photo(&r.paths, ".."), Err(RemoveError::Failed(StoreError::BadId(_)))));
}

#[test]
fn album_lists_photos_newest_first_with_total_size() {
    let r = repo();
    std::fs::write(r.paths.data_dir().join(".gitkeep"), "").expect("gitkeep");
    std::fs::write(r.paths.images_dir().join(".gitkeep"), "").expect("gitkeep");
    let older = OLDER;
    let mut p = processed(older, [1, 2, 3]);
    p.record.taken = "2023-01-01T00:00:00".to_string();
    commit_photo(&r.paths, p, Write::New, None).expect("older");
    existing(&r);

    let a = album(&r.paths).expect("album");
    let ids: Vec<&str> = a.photos.iter().map(|p| p.id.as_str()).collect();
    assert_eq!(ids, vec![ID, older]);
    assert!(a.unreadable.is_empty());
    let expected = u64::try_from(webp([200, 0, 0]).len() + webp([1, 2, 3]).len()).expect("len");
    assert_eq!(a.total_bytes, expected);
}

#[test]
fn album_reports_unreadable_json_instead_of_hiding_it() {
    let r = repo();
    existing(&r);
    std::fs::write(json_path(&r, BROKEN), "{ not json").expect("broken");
    let mut wrong = record(OTHER);
    wrong.id = OLDER.to_string();
    std::fs::write(json_path(&r, OTHER), serde_json::to_string(&wrong).expect("json")).expect("mismatch");

    let a = album(&r.paths).expect("album");
    assert_eq!(a.photos.len(), 1);
    assert_eq!(a.unreadable, vec![format!("{BROKEN}.json"), format!("{OTHER}.json")]);
}

#[test]
fn album_skips_leftovers_of_an_unfinished_commit() {
    let r = repo();
    crash_at(&r, Write::New, Step::JsonStaged);
    let a = album(&r.paths).expect("album");
    assert!(a.photos.is_empty());
    assert!(a.unreadable.is_empty());
    assert_eq!(a.total_bytes, 0);
}

#[test]
fn image_bytes_reads_one_size() {
    let r = repo();
    existing(&r);
    assert_eq!(image_bytes(&r.paths, ID, 640).expect("bytes"), webp([200, 0, 0]));
    assert!(matches!(image_bytes(&r.paths, ID, 1280), Err(StoreError::NotFound(_))));
    assert!(matches!(image_bytes(&r.paths, "../x", 640), Err(StoreError::BadId(_))));
}

#[test]
fn concurrent_title_edits_of_one_photo_all_succeed() {
    let r = repo();
    existing(&r);
    let errors: usize = std::thread::scope(|s| {
        let workers: Vec<_> = ["甲", "乙"]
            .into_iter()
            .map(|title| {
                let paths = &r.paths;
                s.spawn(move || {
                    (0..200).filter(|_| update_text(paths, ID, title, "").is_err()).count()
                })
            })
            .collect();
        workers.into_iter().map(|w| w.join().expect("join")).sum()
    });
    assert_eq!(errors, 0);
    assert!(["甲", "乙"].contains(&read_json(&r, ID).title.as_str()));
    assert_eq!(entries(&r.paths.data_dir()), vec![format!("{ID}.json")]);
}

#[test]
fn title_edit_during_a_replace_waits_and_is_kept() {
    let r = repo();
    existing(&r);
    let paths = r.paths.clone();
    let mut editor = None;
    commit_photo_with(&r.paths, processed(ID, [0, 200, 0]), Write::Replace, None, &mut |s| {
        if s == Step::Verified {
            let paths = paths.clone();
            editor = Some(std::thread::spawn(move || update_text(&paths, ID, "剛打的標題", "")));
            std::thread::sleep(std::time::Duration::from_millis(100));
        }
        Ok(())
    })
    .expect("replace");
    editor.expect("editor started").join().expect("join").expect("update");
    assert_eq!(read_json(&r, ID).title, "剛打的標題");
    assert_eq!(std::fs::read(image_dir(&r, ID).join("640.webp")).expect("image"), webp([0, 200, 0]));
}

#[test]
fn failed_replace_of_a_photo_missing_its_images_leaves_no_new_images() {
    let r = repo();
    existing(&r);
    std::fs::remove_dir_all(image_dir(&r, ID)).expect("rm images");
    let before = snapshot(&r);
    commit_photo_with(&r.paths, processed(ID, [0, 0, 200]), Write::Replace, None, &mut fail_at(Step::Swapped)).expect_err("fails");
    assert_eq!(snapshot(&r), before);
}

#[test]
fn crashed_replace_of_a_photo_missing_its_images_is_cleaned_to_the_old_state() {
    let r = repo();
    existing(&r);
    std::fs::remove_dir_all(image_dir(&r, ID)).expect("rm images");
    let before = snapshot(&r);
    crash_at(&r, Write::Replace, Step::Swapped);
    assert_eq!(clean_leftovers(&r.paths).expect("clean"), 1);
    assert_eq!(snapshot(&r), before);
}

#[test]
fn whole_numbers_are_written_like_javascript() {
    let r = repo();
    let mut p = processed(ID, [200, 0, 0]);
    p.record.focal = Some(28.0);
    p.record.aperture = Some(4.0);
    p.record.ev = Some(0.0);
    commit_photo(&r.paths, p, Write::New, None).expect("commit");
    let text = std::fs::read_to_string(json_path(&r, ID)).expect("json");
    for line in ["\"focal\": 28,", "\"aperture\": 4,", "\"ev\": 0,"] {
        assert!(text.contains(line), "{line} in {text}");
    }
    assert_eq!(read_json(&r, ID).focal, Some(28.0));
}

#[test]
fn title_edit_of_a_photos_mjs_json_changes_only_the_title_line() {
    let r = repo();
    existing(&r);
    let js = std::fs::read_to_string(json_path(&r, ID))
        .expect("json")
        .replace("\"focal\": 18.3", "\"focal\": 28")
        .replace("\"aperture\": 2.8", "\"aperture\": 4")
        .replace("\"ev\": -0.3", "\"ev\": 0");
    std::fs::write(json_path(&r, ID), &js).expect("write js json");
    update_text(&r.paths, ID, "新標題", "舊說明").expect("update");
    let after = std::fs::read_to_string(json_path(&r, ID)).expect("json");
    let differing: Vec<(&str, &str)> = js.lines().zip(after.lines()).filter(|(a, b)| a != b).collect();
    assert_eq!(differing, vec![("  \"title\": \"舊標題\",", "  \"title\": \"新標題\",")]);
}

#[test]
fn clean_leftovers_keeps_tmp_named_files_it_did_not_make() {
    let r = repo();
    std::fs::write(r.paths.data_dir().join(".tmp-notes.json"), "{}").expect("notes");
    std::fs::create_dir(r.paths.images_dir().join(".tmp-mine")).expect("mine");
    assert_eq!(clean_leftovers(&r.paths).expect("clean"), 0);
    assert_eq!(entries(&r.paths.data_dir()), vec![".tmp-notes.json".to_string()]);
    assert_eq!(entries(&r.paths.images_dir()), vec![".tmp-mine".to_string()]);
}

#[test]
fn missing_images_folder_is_an_empty_album() {
    let r = repo();
    existing(&r);
    std::fs::remove_dir_all(r.paths.images_dir()).expect("rm images");
    let a = album(&r.paths).expect("album");
    assert_eq!(a.photos.len(), 1);
    assert_eq!(a.total_bytes, 0);
    assert_eq!(clean_leftovers(&r.paths).expect("clean"), 0);
}

#[test]
fn missing_posts_folder_blocks_nothing() {
    let r = repo();
    existing(&r);
    std::fs::remove_dir_all(r.paths.posts_dir()).expect("rm posts");
    remove_photo(&r.paths, ID).expect("remove");
    assert!(!json_path(&r, ID).exists());
}

#[test]
fn update_text_keeps_the_render_prompt() {
    let r = repo();
    let mut p = processed(ID, [200, 0, 0]);
    p.record.render = Some(Render { tool: RenderTool::ComfyUI, prompt: "a \"quoted\" lighthouse\nin fog".to_string() });
    commit_photo(&r.paths, p, Write::New, None).expect("commit");
    let before = std::fs::read_to_string(json_path(&r, ID)).expect("json");
    assert!(before.contains("\"render\": {\n    \"tool\": \"ComfyUI\",\n    \"prompt\": "), "{before}");

    update_text(&r.paths, ID, "塔", "").expect("update");

    let after = std::fs::read_to_string(json_path(&r, ID)).expect("json");
    let differing: Vec<(&str, &str)> = before.lines().zip(after.lines()).filter(|(a, b)| a != b).collect();
    assert_eq!(differing.len(), 1, "{differing:?}");
    assert_eq!(read_json(&r, ID).render.map(|r| r.prompt), Some("a \"quoted\" lighthouse\nin fog".to_string()));
}

#[test]
fn json_written_before_renders_existed_reads_and_writes_back_unchanged() {
    let r = repo();
    commit_photo(&r.paths, processed(ID, [200, 0, 0]), Write::New, None).expect("commit");
    let before = std::fs::read_to_string(json_path(&r, ID)).expect("json");
    assert!(!before.contains("render"), "{before}");
    let saved = update_text(&r.paths, ID, "", "").expect("update");
    assert_eq!(saved.render, None);
    assert_eq!(std::fs::read_to_string(json_path(&r, ID)).expect("json"), before);
}

#[test]
fn update_focus_adds_only_a_focus_field() {
    let r = repo();
    commit_photo(&r.paths, processed(ID, [200, 0, 0]), Write::New, None).expect("commit");
    let before = std::fs::read_to_string(json_path(&r, ID)).expect("json");
    assert!(!before.contains("focus"), "{before}");

    let saved = update_focus(&r.paths, ID, Some(Focus { x: 50, y: 20 })).expect("focus");

    assert_eq!(saved.focus, Some(Focus { x: 50, y: 20 }));
    let after = std::fs::read_to_string(json_path(&r, ID)).expect("json");
    assert!(after.contains("\"focus\": {\n    \"x\": 50,\n    \"y\": 20\n  }"), "{after}");
    let mut kept = read_json(&r, ID);
    kept.focus = None;
    assert_eq!(kept, serde_json::from_str::<PhotoRecord>(&before).expect("before"));
}

#[test]
fn clearing_focus_writes_back_the_original_json() {
    let r = repo();
    commit_photo(&r.paths, processed(ID, [200, 0, 0]), Write::New, None).expect("commit");
    let before = std::fs::read_to_string(json_path(&r, ID)).expect("json");
    update_focus(&r.paths, ID, Some(Focus { x: 0, y: 100 })).expect("focus");
    update_focus(&r.paths, ID, None).expect("clear");
    assert_eq!(std::fs::read_to_string(json_path(&r, ID)).expect("json"), before);
}

#[test]
fn update_focus_rejects_points_outside_the_photo() {
    let r = repo();
    commit_photo(&r.paths, processed(ID, [200, 0, 0]), Write::New, None).expect("commit");
    let before = std::fs::read_to_string(json_path(&r, ID)).expect("json");
    for focus in [Focus { x: 101, y: 50 }, Focus { x: 50, y: 255 }] {
        let err = update_focus(&r.paths, ID, Some(focus)).expect_err("outside");
        assert!(matches!(err, StoreError::BadFocus { .. }), "{err:?}");
    }
    assert_eq!(std::fs::read_to_string(json_path(&r, ID)).expect("json"), before);
}

#[test]
fn update_focus_of_missing_photo_is_not_found() {
    let r = repo();
    let err = update_focus(&r.paths, ID, None).expect_err("missing");
    assert!(matches!(err, StoreError::NotFound(_)), "{err:?}");
}

#[test]
fn replace_and_title_edits_keep_the_focus() {
    let r = repo();
    existing(&r);
    update_focus(&r.paths, ID, Some(Focus { x: 30, y: 15 })).expect("focus");
    update_text(&r.paths, ID, "新", "").expect("text");
    assert_eq!(read_json(&r, ID).focus, Some(Focus { x: 30, y: 15 }));
    let saved = commit_photo(&r.paths, processed(ID, [0, 0, 200]), Write::Replace, None).expect("replace");
    assert_eq!(saved.focus, Some(Focus { x: 30, y: 15 }));
    assert_eq!(read_json(&r, ID).focus, Some(Focus { x: 30, y: 15 }));
}

fn with_series(r: &Repo) -> String {
    let mut p = processed(ID, [200, 0, 0]);
    p.record.render = Some(Render { tool: RenderTool::ComfyUI, prompt: "塔".to_string() });
    commit_photo(&r.paths, p, Write::New, None).expect("commit");
    let plain = std::fs::read_to_string(json_path(r, ID)).expect("json");
    let tagged = format!("{},\n  \"series\": \"taiwan\"\n}}\n", plain.trim_end().trim_end_matches('}').trim_end());
    std::fs::write(json_path(r, ID), &tagged).expect("write tagged");
    tagged
}

#[test]
fn title_edit_keeps_the_series_and_every_other_byte() {
    let r = repo();
    let before = with_series(&r);
    update_text(&r.paths, ID, "高雄", "").expect("update");
    let after = std::fs::read_to_string(json_path(&r, ID)).expect("json");
    let differing: Vec<(&str, &str)> = before.lines().zip(after.lines()).filter(|(a, b)| a != b).collect();
    assert_eq!(differing, vec![("  \"title\": \"\",", "  \"title\": \"高雄\",")]);
    assert_eq!(before.lines().count(), after.lines().count());
}

#[test]
fn focus_edit_keeps_the_series() {
    let r = repo();
    let before = with_series(&r);
    update_focus(&r.paths, ID, Some(Focus { x: 40, y: 10 })).expect("focus");
    update_focus(&r.paths, ID, None).expect("clear");
    assert_eq!(std::fs::read_to_string(json_path(&r, ID)).expect("json"), before);
    assert_eq!(read_json(&r, ID).series.as_deref(), Some("taiwan"));
}

#[test]
fn replace_keeps_the_series() {
    let r = repo();
    with_series(&r);
    let mut p = processed(ID, [0, 0, 200]);
    p.record.render = Some(Render { tool: RenderTool::ComfyUI, prompt: "塔".to_string() });
    let saved = commit_photo(&r.paths, p, Write::Replace, None).expect("replace");
    assert_eq!(saved.series.as_deref(), Some("taiwan"));
    assert_eq!(read_json(&r, ID).series.as_deref(), Some("taiwan"));
}
