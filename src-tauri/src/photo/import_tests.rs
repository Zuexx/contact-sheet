use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::time::SystemTime;

use exif::Tag;
use image::{RgbImage, RgbaImage};
use tempfile::TempDir;

use super::import::{Budget, Camera, Candidate, ImportEvent, ImportJob, ImportSummary, Importing, run, run_with_budget, scan, thumbnail};
use super::process::{ProcessError, identify};
use super::store::{PhotoId, RepoPaths, Write};
use super::test_images::{ascii, comfy_png, comfy_png_with_node, gps_fields, jpeg, jpeg_with_thumbnail, png_rgba, short, solid, tiff_rgb16};

struct Repo {
    dir: TempDir,
    paths: RepoPaths,
}

impl Repo {
    fn originals(&self) -> PathBuf {
        self.dir.path().join("originals")
    }

    fn put(&self, name: &str, bytes: &[u8]) -> PathBuf {
        let path = self.originals().join(name);
        fs::create_dir_all(path.parent().expect("parent")).expect("mkdir");
        fs::write(&path, bytes).expect("write original");
        path
    }

    fn has_photo(&self, id: &str) -> bool {
        self.paths.data_dir().join(format!("{id}.json")).exists() && self.paths.images_dir().join(id).is_dir()
    }

    fn photo_count(&self) -> usize {
        fs::read_dir(self.paths.data_dir()).expect("data dir").count()
    }
}

fn repo() -> Repo {
    let dir = tempfile::tempdir().expect("tempdir");
    for sub in ["site/src/data/photos", "site/public/photos", "site/src/content/posts"] {
        fs::create_dir_all(dir.path().join(sub)).expect("mkdir");
    }
    fs::write(
        dir.path().join("site/src/data/cameras.json"),
        r#"{ "RICOH GR III": { "name": "GR III", "slug": "gr3", "brand": "Ricoh" } }"#,
    )
    .expect("cameras");
    let paths = RepoPaths::new(dir.path().to_path_buf());
    Repo { dir, paths }
}

fn shot(time: &str) -> Vec<u8> {
    jpeg(&solid(16, 8, [120, 80, 40]), &[ascii(Tag::DateTimeOriginal, time)], None)
}

fn shot_with_camera(time: &str, make: &str, model: &str) -> Vec<u8> {
    jpeg(
        &solid(16, 8, [120, 80, 40]),
        &[ascii(Tag::DateTimeOriginal, time), ascii(Tag::Make, make), ascii(Tag::Model, model)],
        None,
    )
}

fn source(path: &Path) -> String {
    path.to_string_lossy().into_owned()
}

fn job(path: &Path, mode: Write) -> ImportJob {
    ImportJob { source: source(path), mode }
}

fn import(r: &Repo, jobs: Vec<ImportJob>) -> (ImportSummary, Vec<ImportEvent>) {
    let events = Mutex::new(Vec::new());
    let summary = run(&r.paths, jobs, None, &AtomicBool::new(false), |e| events.lock().expect("events").push(e)).expect("run");
    (summary, events.into_inner().expect("events"))
}

fn done_ids(events: &[ImportEvent]) -> Vec<String> {
    events
        .iter()
        .filter_map(|e| match e {
            ImportEvent::Done { id, .. } => Some(id.clone()),
            ImportEvent::Started { .. } | ImportEvent::Failed { .. } => None,
        })
        .collect()
}

fn only_id(r: &Repo) -> String {
    let names: Vec<String> = fs::read_dir(r.paths.data_dir())
        .expect("data dir")
        .map(|e| e.expect("entry").file_name().to_string_lossy().trim_end_matches(".json").to_string())
        .collect();
    assert_eq!(names.len(), 1, "{names:?}");
    names[0].clone()
}

#[test]
fn folder_is_scanned_one_level_deep_without_hidden_files() {
    let r = repo();
    r.put("DSC_0001.JPG", &shot("2024:05:01 09:30:00"));
    r.put("sub/DSC_0002.JPG", &shot("2024:05:01 09:31:00"));
    r.put(".DS_Store", b"junk");
    let found = scan(&r.paths, vec![r.originals()]);
    assert_eq!(
        found,
        [Candidate::New { source: source(&r.originals().join("DSC_0001.JPG")), render: false }]
    );
}

#[test]
fn files_that_are_not_photos_are_unsupported() {
    let r = repo();
    let heic = r.put("IMG_1.heic", b"\0\0\0\x18ftypheic\0\0\0\0mif1heic");
    let text = r.put("notes.txt", b"hello");
    let missing = r.originals().join("gone.jpg");
    let found = scan(&r.paths, vec![heic.clone(), text.clone(), missing.clone()]);
    let sources: Vec<String> = found
        .iter()
        .map(|c| match c {
            Candidate::Unsupported { source, reason } => {
                assert!(!reason.is_empty());
                source.clone()
            }
            other => panic!("expected unsupported: {other:?}"),
        })
        .collect();
    assert_eq!(sources, [source(&heic), source(&text), source(&missing)]);
}

#[test]
fn already_imported_photo_is_a_duplicate() {
    let r = repo();
    let path = r.put("DSC_0001.JPG", &shot("2024:05:01 09:30:00"));
    let (summary, events) = import(&r, vec![job(&path, Write::New)]);
    assert_eq!(summary.done, 1);
    let today = jiff::Zoned::now().strftime("%Y-%m-%d").to_string();
    assert_eq!(
        scan(&r.paths, vec![path.clone()]),
        [Candidate::Duplicate { source: source(&path), id: done_ids(&events)[0].clone(), imported: today, render: false }]
    );
}

#[test]
fn two_copies_of_one_photo_in_one_batch() {
    let r = repo();
    let first = r.put("a/DSC_0001.JPG", &shot("2024:05:01 09:30:00"));
    let second = r.put("b/DSC_0001.jpg", &shot("2024:05:01 09:30:00"));
    let found = scan(&r.paths, vec![first.clone(), second.clone()]);
    assert_eq!(found, [Candidate::New { source: source(&first), render: false }, Candidate::DuplicateInBatch { source: source(&second) }]);
}

#[test]
fn an_edited_export_of_an_imported_photo_is_a_duplicate() {
    let r = repo();
    let path = r.put("DSC_0001.JPG", &colored_shot("2024:05:01 09:30:00", [255, 0, 0]));
    import(&r, vec![job(&path, Write::New)]);
    let edited = r.put("export/DSC_0001.jpg", &colored_shot("2024:05:01 09:30:00", [0, 0, 255]));
    assert!(matches!(&scan(&r.paths, vec![edited])[0], Candidate::Duplicate { id, .. } if *id == only_id(&r)));
}

#[test]
fn a_different_name_time_or_camera_is_a_new_photo() {
    let r = repo();
    let path = r.put("DSC_0001.JPG", &shot_with_camera("2024:05:01 09:30:00", "RICOH IMAGING", "RICOH GR III"));
    import(&r, vec![job(&path, Write::New)]);
    let others = [
        r.put("DSC_0002.JPG", &shot_with_camera("2024:05:01 09:30:00", "RICOH IMAGING", "RICOH GR III")),
        r.put("t/DSC_0001.JPG", &shot_with_camera("2024:05:01 09:30:01", "RICOH IMAGING", "RICOH GR III")),
        r.put("m/DSC_0001.JPG", &shot_with_camera("2024:05:01 09:30:00", "RICOH IMAGING", "RICOH GR IIIx")),
        r.put("k/DSC_0001.JPG", &shot_with_camera("2024:05:01 09:30:00", "FUJIFILM", "RICOH GR III")),
    ];
    for path in others {
        assert_eq!(scan(&r.paths, vec![path.clone()]), [Candidate::New { source: source(&path), render: false }], "{}", path.display());
    }
}

#[test]
fn the_same_file_picked_twice_is_listed_once() {
    let r = repo();
    let path = r.put("DSC_0001.JPG", &shot("2024:05:01 09:30:00"));
    let found = scan(&r.paths, vec![path.clone(), r.originals(), path]);
    assert_eq!(found.len(), 1);
    assert!(matches!(found[0], Candidate::New { .. }));
}

#[test]
fn every_kind_of_file_is_recognised_after_import() {
    let r = repo();
    let with_time = r.put("DSC_0001.JPG", &shot_with_camera("2024:05:01 09:30:00", " RICOH IMAGING ", "RICOH GR III"));
    let without_exif = r.put("scan.png", &png_rgba(&RgbaImage::from_pixel(8, 8, image::Rgba([1, 2, 3, 255])), None));
    let tiff = r.put("film.tif", &tiff_rgb16(8, 8, [100, 200, 300]));
    for path in [with_time, without_exif, tiff] {
        let (summary, events) = import(&r, vec![job(&path, Write::New)]);
        assert_eq!(summary.done, 1, "{}", path.display());
        let id = done_ids(&events)[0].clone();
        assert!(matches!(&scan(&r.paths, vec![path.clone()])[0], Candidate::Duplicate { id: found, .. } if *found == id), "{}", path.display());
        let json = fs::read_to_string(r.paths.data_dir().join(format!("{id}.json"))).expect("json");
        let record: super::record::PhotoRecord = serde_json::from_str(&json).expect("record");
        let modified = fs::metadata(&path).and_then(|m| m.modified()).expect("mtime");
        let name = path.file_name().and_then(|n| n.to_str()).expect("name");
        assert_eq!(identify(fs::File::open(&path).map(std::io::BufReader::new).expect("open"), name, modified).expect("identify"), record.origin());
    }
}

#[test]
fn run_imports_and_reports_each_photo() {
    let r = repo();
    let a = r.put("DSC_0001.JPG", &shot("2024:05:01 09:30:00"));
    let b = r.put("DSC_0002.JPG", &shot("2024:05:01 09:31:00"));
    let text = r.put("notes.txt", b"hello");
    let (summary, events) = import(&r, vec![job(&a, Write::New), job(&b, Write::New), job(&text, Write::New)]);
    assert_eq!((summary.done, summary.failed, summary.cancelled), (2, 1, 0));
    let ids = done_ids(&events);
    assert_eq!(ids.len(), 2);
    assert_ne!(ids[0], ids[1]);
    for id in &ids {
        assert!(PhotoId::parse(id).is_some(), "{id}");
        assert!(r.has_photo(id), "{id}");
    }
    let mut sources: Vec<String> = events
        .iter()
        .filter_map(|e| match e {
            ImportEvent::Done { source, .. } => Some(source.clone()),
            ImportEvent::Started { .. } | ImportEvent::Failed { .. } => None,
        })
        .collect();
    sources.sort();
    assert_eq!(sources, [source(&a), source(&b)]);
    assert!(events.iter().any(|e| matches!(e, ImportEvent::Failed { source: s, reason } if *s == source(&text) && !reason.is_empty())));
}

#[test]
fn new_on_an_existing_photo_fails_and_replace_keeps_the_title() {
    let r = repo();
    let path = r.put("DSC_0001.JPG", &shot("2024:05:01 09:30:00"));
    import(&r, vec![job(&path, Write::New)]);
    let id = only_id(&r);
    super::store::update_text(&r.paths, &id, "標題", "說明").expect("title");

    let (again, _) = import(&r, vec![job(&path, Write::New)]);
    assert_eq!((again.done, again.failed), (0, 1));
    assert_eq!(r.photo_count(), 1);

    let edited = r.put("export/DSC_0001.JPG", &colored_shot("2024:05:01 09:30:00", [0, 0, 255]));
    let (replaced, events) = import(&r, vec![job(&edited, Write::Replace)]);
    assert_eq!(replaced.done, 1);
    assert_eq!(done_ids(&events), std::slice::from_ref(&id));
    assert_eq!(only_id(&r), id);
    let json = fs::read_to_string(r.paths.data_dir().join(format!("{id}.json"))).expect("json");
    assert!(json.contains("\"title\": \"標題\"") && json.contains("\"caption\": \"說明\""), "{json}");
}

#[test]
fn cancelled_before_start_imports_nothing() {
    let r = repo();
    let jobs: Vec<ImportJob> =
        (0..4).map(|i| job(&r.put(&format!("DSC_000{i}.JPG"), &shot("2024:05:01 09:30:00")), Write::New)).collect();
    let summary = run(&r.paths, jobs, None, &AtomicBool::new(true), |_| {}).expect("run");
    assert_eq!((summary.done, summary.failed, summary.cancelled), (0, 0, 4));
    assert_eq!(r.photo_count(), 0);
    assert_eq!(fs::read_dir(r.paths.images_dir()).expect("images").count(), 0);
}

#[test]
fn cancel_keeps_finished_photos_and_skips_the_rest() {
    let r = repo();
    let n = rayon::current_num_threads() * 3 + 1;
    let jobs: Vec<ImportJob> = (0..n)
        .map(|i| job(&r.put(&format!("IMG_{i:03}.JPG"), &shot(&format!("2024:05:01 09:{:02}:00", i % 60))), Write::New))
        .collect();
    let cancel = AtomicBool::new(false);
    let done = Mutex::new(Vec::new());
    let summary = run(&r.paths, jobs, None, &cancel, |e| {
        if let ImportEvent::Done { id, .. } = e {
            done.lock().expect("done").push(id);
        }
        cancel.store(true, Ordering::SeqCst);
    })
    .expect("run");
    let done = done.into_inner().expect("done");
    assert!(summary.done >= 1 && summary.cancelled >= 1, "{summary:?}");
    assert_eq!(summary.done + summary.cancelled + summary.failed, n as u32);
    assert_eq!(done.len(), summary.done as usize);
    assert!(done.iter().all(|id| r.has_photo(id)));
    assert_eq!(r.photo_count(), done.len());
    assert_eq!(fs::read_dir(r.paths.images_dir()).expect("images").count(), done.len());
}

#[test]
fn originals_are_never_changed() {
    let r = repo();
    let mut gps = gps_fields();
    gps.push(ascii(Tag::DateTimeOriginal, "2024:05:01 09:30:00"));
    let originals = [
        r.put("DSC_0001.JPG", &jpeg(&solid(32, 16, [200, 10, 10]), &gps, None)),
        r.put("scan.png", &png_rgba(&RgbaImage::from_pixel(8, 8, image::Rgba([1, 2, 3, 128])), None)),
        r.put("film.tif", &tiff_rgb16(8, 8, [100, 200, 300])),
        r.put("web.webp", &webp::Encoder::from_rgb(RgbImage::new(8, 8).as_raw(), 8, 8).encode(80.0)),
        r.put("IMG_0001.HEIC", &heic_fixture("portrait.heic")),
        r.put("ComfyUI_00001_.png", &comfy_png("tower")),
    ];
    let before: Vec<(Vec<u8>, SystemTime)> = originals
        .iter()
        .map(|p| (fs::read(p).expect("read"), fs::metadata(p).and_then(|m| m.modified()).expect("mtime")))
        .collect();

    scan(&r.paths, vec![r.originals()]);
    let jobs = originals.iter().map(|p| job(p, Write::New)).collect();
    let (summary, _) = import(&r, jobs);
    assert_eq!(summary.done, 6, "{summary:?}");
    let replace = originals.iter().map(|p| job(p, Write::Replace)).collect();
    import(&r, replace);

    for (path, (bytes, modified)) in originals.iter().zip(before) {
        assert_eq!(fs::read(path).expect("read"), bytes, "{}", path.display());
        assert_eq!(fs::metadata(path).and_then(|m| m.modified()).expect("mtime"), modified, "{}", path.display());
    }
    assert_eq!(fs::read_dir(r.originals()).expect("originals").count(), 6);
}

#[test]
fn unknown_cameras_are_listed_once() {
    let r = repo();
    let jobs = vec![
        job(&r.put("a.jpg", &shot_with_camera("2024:05:01 09:30:00", "RICOH IMAGING", "RICOH GR III")), Write::New),
        job(&r.put("b.jpg", &shot_with_camera("2024:05:01 09:31:00", "Acme", "Mystery 1")), Write::New),
        job(&r.put("c.jpg", &shot_with_camera("2024:05:01 09:32:00", "Acme", "Mystery 1")), Write::New),
        job(&r.put("d.jpg", &shot("2024:05:01 09:33:00")), Write::New),
    ];
    let (summary, _) = import(&r, jobs);
    assert_eq!(summary.done, 4);
    assert_eq!(summary.unknown_cameras, [Camera { make: "Acme".into(), model: "Mystery 1".into() }]);
}

#[test]
fn every_iphone_counts_as_a_known_camera() {
    let r = repo();
    let jobs = vec![
        job(&r.put("a.jpg", &shot_with_camera("2024:05:01 09:30:00", "Apple", "iPhone 15 Pro Max")), Write::New),
        job(&r.put("b.jpg", &shot_with_camera("2024:05:01 09:31:00", "Apple", "iPhone 12 mini")), Write::New),
        job(&r.put("c.jpg", &shot_with_camera("2024:05:01 09:32:00", "Apple", "iPad Pro")), Write::New),
        job(&r.put("d.jpg", &shot_with_camera("2024:05:01 09:33:00", "Acme", "iPhone Clone")), Write::New),
    ];
    let (summary, _) = import(&r, jobs);
    assert_eq!(summary.done, 4);
    assert_eq!(
        summary.unknown_cameras,
        [Camera { make: "Acme".into(), model: "iPhone Clone".into() }, Camera { make: "Apple".into(), model: "iPad Pro".into() }]
    );
}

#[test]
fn only_one_import_at_a_time() {
    let importing = Importing::default();
    let first = importing.start().expect("first");
    assert!(importing.start().is_err());
    assert!(importing.cancel());
    assert!(first.cancel.load(Ordering::SeqCst));
    drop(first);
    assert!(!importing.cancel());
    let again = importing.start().expect("again");
    assert!(!again.cancel.load(Ordering::SeqCst));
}

#[test]
fn budget_limits_pixels_in_flight() {
    let budget = Budget::new(100);
    let in_flight = AtomicU64::new(0);
    let peak = AtomicU64::new(0);
    std::thread::scope(|s| {
        for want in [60, 60, 30, 500, 10, 40] {
            let (budget, in_flight, peak) = (&budget, &in_flight, &peak);
            s.spawn(move || {
                let _permit = budget.acquire(want);
                let now = in_flight.fetch_add(want.min(100), Ordering::SeqCst) + want.min(100);
                peak.fetch_max(now, Ordering::SeqCst);
                std::thread::sleep(std::time::Duration::from_millis(20));
                in_flight.fetch_sub(want.min(100), Ordering::SeqCst);
            });
        }
    });
    assert!(peak.load(Ordering::SeqCst) <= 100);
}

fn colored_shot(time: &str, rgb: [u8; 3]) -> Vec<u8> {
    jpeg(&solid(16, 8, rgb), &[ascii(Tag::DateTimeOriginal, time)], None)
}

fn unsupported_reason(c: &Candidate) -> &str {
    match c {
        Candidate::Unsupported { reason, .. } => reason,
        other => panic!("expected unsupported: {other:?}"),
    }
}

#[test]
fn chinese_names_shot_in_the_same_second_are_two_photos() {
    let r = repo();
    let cat = r.put("貓.jpg", &colored_shot("2024:05:01 09:30:00", [255, 0, 0]));
    let dog = r.put("狗.jpg", &colored_shot("2024:05:01 09:30:00", [0, 0, 255]));
    assert_eq!(scan(&r.paths, vec![cat.clone(), dog.clone()]), [Candidate::New { source: source(&cat), render: false }, Candidate::New { source: source(&dog), render: false }]);
    let (summary, events) = import(&r, vec![job(&cat, Write::New), job(&dog, Write::New)]);
    assert_eq!(summary.done, 2);
    let ids = done_ids(&events);
    assert_ne!(ids[0], ids[1]);
    assert!(matches!(&scan(&r.paths, vec![dog])[0], Candidate::Duplicate { .. }));
}

#[test]
fn replace_of_a_photo_that_was_never_imported_adds_it() {
    let r = repo();
    let path = r.put("DSC_0001.JPG", &shot("2024:05:01 09:30:00"));
    let (summary, events) = import(&r, vec![job(&path, Write::Replace)]);
    assert_eq!(summary.done, 1);
    assert!(PhotoId::parse(&done_ids(&events)[0]).is_some());
}

#[test]
fn two_new_copies_of_one_photo_in_one_run_import_once() {
    let r = repo();
    let first = r.put("a/DSC_0001.JPG", &shot("2024:05:01 09:30:00"));
    let second = r.put("b/DSC_0001.JPG", &shot("2024:05:01 09:30:00"));
    let (summary, _) = import(&r, vec![job(&first, Write::New), job(&second, Write::New)]);
    assert_eq!((summary.done, summary.failed), (1, 1));
    assert_eq!(r.photo_count(), 1);
}

#[test]
fn cancel_reaches_photos_waiting_for_the_budget() {
    let r = repo();
    let threads = 8;
    let jobs: Vec<ImportJob> = (0..threads)
        .map(|i| {
            let bytes = jpeg(&solid(600, 400, [90, 90, 90]), &[ascii(Tag::DateTimeOriginal, &format!("2024:05:01 09:{i:02}:00"))], None);
            job(&r.put(&format!("BIG{i}.JPG"), &bytes), Write::New)
        })
        .collect();
    let cancel = AtomicBool::new(false);
    let budget = Budget::new(1);
    let pool = rayon::ThreadPoolBuilder::new().num_threads(threads).build().expect("pool");
    let summary = pool.install(|| run_with_budget(&r.paths, jobs, None, &cancel, &budget, |_| cancel.store(true, Ordering::SeqCst))).expect("run");
    assert!(summary.done <= 3, "{summary:?}");
    assert_eq!(summary.done + summary.cancelled, threads as u32, "{summary:?}");
    assert_eq!(r.photo_count(), summary.done as usize);
}

#[cfg(unix)]
#[test]
fn a_picked_fifo_is_unsupported_instead_of_hanging() {
    let r = repo();
    fs::create_dir_all(r.originals()).expect("mkdir");
    let fifo = r.originals().join("pipe.jpg");
    assert!(std::process::Command::new("mkfifo").arg(&fifo).status().expect("mkfifo").success());
    let paths = r.paths.clone();
    let (tx, rx) = std::sync::mpsc::channel();
    let picked = fifo.clone();
    std::thread::spawn(move || {
        let found = scan(&paths, vec![picked.clone()]);
        let summary = run(&paths, vec![job(&picked, Write::New)], None, &AtomicBool::new(false), |_| {}).expect("run");
        let _ = tx.send((found, summary));
    });
    let (found, summary) = rx.recv_timeout(std::time::Duration::from_secs(10)).expect("scan and run must not hang on a FIFO");
    assert!(!unsupported_reason(&found[0]).is_empty());
    assert_eq!(summary.failed, 1);
}

fn small_jpeg(width: u32, height: u32) -> Vec<u8> {
    jpeg(&solid(width, height, [200, 40, 40]), &[], None)
}

#[test]
fn thumbnail_is_the_jpeg_embedded_in_exif() {
    let r = repo();
    let thumb = small_jpeg(16, 8);
    let path = r.put("DSC_0001.JPG", &jpeg_with_thumbnail(&solid(64, 32, [10, 10, 10]), &[ascii(Tag::DateTimeOriginal, "2024:05:01 09:30:00")], &thumb));
    assert_eq!(thumbnail(&path), Some(thumb));
}

#[test]
fn thumbnail_is_none_for_what_is_not_a_photo() {
    let r = repo();
    let text = r.put("notes.txt", b"hello");
    assert_eq!(thumbnail(&text), None);
    assert_eq!(thumbnail(&r.originals().join("missing.jpg")), None);
    assert_eq!(thumbnail(&r.originals()), None);
}

#[test]
fn thumbnail_of_a_rotated_photo_is_turned_upright() {
    let r = repo();
    let fields = [ascii(Tag::DateTimeOriginal, "2024:05:01 09:30:00"), short(Tag::Orientation, 6)];
    let path = r.put("DSC_0001.JPG", &jpeg_with_thumbnail(&solid(64, 32, [10, 10, 10]), &fields, &small_jpeg(16, 8)));
    let bytes = thumbnail(&path).expect("thumbnail");
    let upright = image::load_from_memory(&bytes).expect("decode");
    assert_eq!((upright.width(), upright.height()), (8, 16));
}

#[test]
fn reading_a_thumbnail_leaves_the_original_untouched() {
    let r = repo();
    let bytes = jpeg_with_thumbnail(&solid(64, 32, [10, 10, 10]), &[ascii(Tag::DateTimeOriginal, "2024:05:01 09:30:00")], &small_jpeg(16, 8));
    let path = r.put("DSC_0001.JPG", &bytes);
    let modified = fs::metadata(&path).expect("meta").modified().expect("mtime");
    assert!(thumbnail(&path).is_some());
    assert_eq!(fs::read(&path).expect("read"), bytes);
    assert_eq!(fs::metadata(&path).expect("meta").modified().expect("mtime"), modified);
}

#[test]
fn each_photo_reports_started_before_its_result() {
    let r = repo();
    let a = r.put("DSC_0001.JPG", &shot("2024:05:01 09:30:00"));
    let b = r.put("DSC_0002.JPG", &shot("2024:05:01 09:31:00"));
    let (_, events) = import(&r, vec![job(&a, Write::New), job(&b, Write::New)]);
    for path in [&a, &b] {
        let mine: Vec<&ImportEvent> = events.iter().filter(|e| event_source(e) == source(path)).collect();
        assert!(matches!(mine.as_slice(), [ImportEvent::Started { .. }, ImportEvent::Done { .. }]), "{mine:?}");
    }
}

#[test]
fn photos_cancelled_before_they_start_never_report_started() {
    let r = repo();
    let a = r.put("DSC_0001.JPG", &shot("2024:05:01 09:30:00"));
    let events = Mutex::new(Vec::new());
    let summary = run(&r.paths, vec![job(&a, Write::New)], None, &AtomicBool::new(true), |e| events.lock().expect("events").push(e)).expect("run");
    assert_eq!(summary.cancelled, 1);
    assert!(events.into_inner().expect("events").is_empty());
}

fn event_source(e: &ImportEvent) -> String {
    match e {
        ImportEvent::Started { source } | ImportEvent::Done { source, .. } | ImportEvent::Failed { source, .. } => source.clone(),
    }
}

fn heic_fixture(name: &str) -> Vec<u8> {
    fs::read(Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/heic").join(name)).expect("read fixture")
}

#[test]
fn heic_is_a_new_photo_and_live_photo_movies_are_unsupported() {
    let r = repo();
    let heic = r.put("IMG_0001.HEIC", &heic_fixture("portrait.heic"));
    let movie = r.put("IMG_0001.MOV", b"\0\0\0\x14ftypqt  \0\0\0\0qt  ");
    let fake = r.put("IMG_0002.heic", b"\0\0\0\x18ftypheic\0\0\0\0mif1heic");
    let found = scan(&r.paths, vec![heic.clone(), movie.clone(), fake.clone()]);
    assert_eq!(found[0], Candidate::New { source: source(&heic), render: false });
    assert_eq!(unsupported_reason(&found[1]), ProcessError::Unsupported.to_string());
    let decode_prefix = ProcessError::Decode(String::new()).to_string();
    assert!(unsupported_reason(&found[2]).starts_with(&decode_prefix), "{}", unsupported_reason(&found[2]));
}

#[test]
fn run_imports_a_heic_upright() {
    let r = repo();
    let heic = r.put("IMG_0001.HEIC", &heic_fixture("portrait.heic"));
    let (summary, events) = import(&r, vec![job(&heic, Write::New)]);
    assert_eq!(summary.done, 1, "{events:?}");
    let id = only_id(&r);
    assert!(r.has_photo(&id));
    let json: serde_json::Value =
        serde_json::from_slice(&fs::read(r.paths.data_dir().join(format!("{id}.json"))).expect("json")).expect("parse");
    assert_eq!((json["width"].as_u64(), json["height"].as_u64()), (Some(200), Some(300)));
    assert_eq!(json["make"], "Apple");
    assert_eq!(json["lens"], "6.765mm f/1.78");
    assert_eq!(scan(&r.paths, vec![heic.clone()]).len(), 1);
    assert!(matches!(&scan(&r.paths, vec![heic])[0], Candidate::Duplicate { id: dup, .. } if *dup == id));
}

#[test]
fn renders_are_new_photos_and_unreadable_prompts_are_unsupported() {
    let r = repo();
    let render = r.put("ComfyUI_00001_.png", &comfy_png("a lighthouse"));
    let unreadable = r.put("ComfyUI_00002_.png", &comfy_png_with_node("easy positive"));
    let found = scan(&r.paths, vec![render.clone(), unreadable.clone()]);
    assert_eq!(found[0], Candidate::New { source: source(&render), render: true });
    assert!(unsupported_reason(&found[1]).contains("easy positive"), "{found:?}");

    let (summary, _) = import(&r, vec![job(&render, Write::New)]);
    assert_eq!(summary.done, 1, "{summary:?}");
    assert!(summary.unknown_cameras.is_empty(), "{summary:?}");
    let saved: serde_json::Value =
        serde_json::from_str(&fs::read_to_string(r.paths.data_dir().join(format!("{}.json", only_id(&r)))).expect("json")).expect("parse");
    assert_eq!(saved["render"]["prompt"], "a lighthouse");
    assert_eq!(saved["make"], "ComfyUI");

    let again = scan(&r.paths, vec![render.clone()]);
    assert!(matches!(&again[0], Candidate::Duplicate { .. }), "{again:?}");
}

#[test]
fn an_unreadable_prompt_fails_at_run_too() {
    let r = repo();
    let unreadable = r.put("ComfyUI_00002_.png", &comfy_png_with_node("easy positive"));
    let (summary, events) = import(&r, vec![job(&unreadable, Write::New)]);
    assert_eq!(summary.failed, 1, "{summary:?}");
    assert!(events.iter().any(|e| matches!(e, ImportEvent::Failed { reason, .. } if reason.contains("easy positive"))), "{events:?}");
    assert_eq!(r.photo_count(), 0);
}

fn decoded(bytes: &[u8]) -> image::DynamicImage {
    image::load_from_memory_with_format(bytes, image::ImageFormat::Jpeg).expect("preview is a jpeg")
}

#[test]
fn a_png_without_an_embedded_thumbnail_is_shrunk_for_its_preview() {
    let r = repo();
    let path = r.put("render.png", &png_rgba(&RgbaImage::from_pixel(1000, 1600, image::Rgba([200, 30, 30, 255])), None));
    let preview = decoded(&thumbnail(&path).expect("preview"));
    assert_eq!((preview.width(), preview.height()), (200, 320));
    let pixel = preview.to_rgb8().get_pixel(100, 160).0;
    assert!(pixel[0] > 180 && pixel[1] < 60 && pixel[2] < 60, "{pixel:?}");
}

#[test]
fn a_jpeg_without_an_embedded_thumbnail_is_shrunk_upright() {
    let r = repo();
    let fields = [ascii(Tag::DateTimeOriginal, "2024:05:01 09:30:00"), short(Tag::Orientation, 6)];
    let path = r.put("DSC_0001.JPG", &jpeg(&solid(800, 400, [10, 10, 10]), &fields, None));
    let preview = decoded(&thumbnail(&path).expect("preview"));
    assert_eq!((preview.width(), preview.height()), (160, 320));
}

#[test]
fn a_small_photo_is_not_enlarged_for_its_preview() {
    let r = repo();
    let path = r.put("DSC_0001.JPG", &shot("2024:05:01 09:30:00"));
    let preview = decoded(&thumbnail(&path).expect("preview"));
    assert_eq!((preview.width(), preview.height()), (16, 8));
}

#[test]
fn a_heic_without_an_embedded_thumbnail_gets_a_preview() {
    if !cfg!(any(target_os = "macos", windows)) {
        return;
    }
    let r = repo();
    let path = r.put("IMG_0001.HEIC", &heic_fixture("portrait.heic"));
    let preview = decoded(&thumbnail(&path).expect("preview"));
    assert!(preview.height() > preview.width());
}

fn run_into(r: &Repo, jobs: Vec<ImportJob>, series: Option<&str>) -> Result<ImportSummary, super::store::StoreError> {
    run(&r.paths, jobs, series, &AtomicBool::new(false), |_| {})
}

fn saved_series(r: &Repo, id: &str) -> serde_json::Value {
    let text = fs::read_to_string(r.paths.data_dir().join(format!("{id}.json"))).expect("json");
    serde_json::from_str::<serde_json::Value>(&text).expect("parse")["series"].clone()
}

#[test]
fn a_series_given_to_the_batch_is_written_only_to_renders() {
    let r = repo();
    super::series::create(&r.paths, "taiwan", "台灣各縣市").expect("series");
    let render = r.put("ComfyUI_00001_.png", &comfy_png("a lighthouse"));
    let photo = r.put("DSC_0001.JPG", &shot("2024:05:01 09:30:00"));
    let summary = run_into(&r, vec![job(&render, Write::New), job(&photo, Write::New)], Some("taiwan")).expect("run");
    assert_eq!(summary.done, 2, "{summary:?}");
    let album = super::store::album(&r.paths).expect("album").photos;
    for record in album {
        let expected = if record.render.is_some() { serde_json::json!("taiwan") } else { serde_json::Value::Null };
        assert_eq!(saved_series(&r, &record.id), expected, "{}", record.file);
    }
}

#[test]
fn a_missing_series_stops_the_whole_batch() {
    let r = repo();
    let render = r.put("ComfyUI_00001_.png", &comfy_png("a lighthouse"));
    let err = run_into(&r, vec![job(&render, Write::New)], Some("nope"));
    assert!(matches!(err, Err(super::store::StoreError::NoSeries(ref slug)) if slug == "nope"), "{err:?}");
    assert_eq!(r.photo_count(), 0);
}
