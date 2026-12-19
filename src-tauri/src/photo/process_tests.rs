use std::io::Cursor;
use std::time::{Duration, SystemTime};

use base64::Engine;
use exif::Tag;
use image::{GenericImageView, RgbImage};

use super::process::{ProcessError, Processed, identify, process, round_focal, shutter, webp_has_metadata};
use super::record::Origin;
use super::render::{Render, RenderTool};
use super::store::PhotoId;
use super::test_images::{
    COMFY_SECRETS, adobe_rgb_icc, comfy_graph, png_spliced, text_chunk, ascii, comfy_png, comfy_png_with_node, broken_rgb_icc, exif_tiff, gps_fields, jpeg, png_claiming_size, png_rgba, rational, short, solid,
    srational, tiff_rgb16,
};

const NO_FILE_TIME: SystemTime = SystemTime::UNIX_EPOCH;

const ID: &str = "3f2b8c1e-9a4d-4e7f-8b21-6c0d5e9a1f47";

fn id() -> PhotoId {
    PhotoId::parse(ID).expect("id")
}

fn run(bytes: &[u8]) -> Processed {
    process(bytes, "DSC_0012.JPG", NO_FILE_TIME, &id()).expect("process")
}

fn decode(webp: &[u8]) -> image::DynamicImage {
    image::load_from_memory_with_format(webp, image::ImageFormat::WebP).expect("decode webp")
}

fn image_of(p: &Processed, size: u32) -> image::DynamicImage {
    let (_, bytes) = p.images.iter().find(|(s, _)| *s == size).expect("size present");
    decode(bytes)
}

#[test]
fn taken_from_date_time_original_and_id_from_the_caller() {
    let src = jpeg(
        &solid(16, 8, [90, 90, 90]),
        &[ascii(Tag::DateTimeOriginal, "2024:05:01 13:45:09"), ascii(Tag::DateTimeDigitized, "2023:01:01 00:00:00")],
        None,
    );
    let p = run(&src);
    assert_eq!(p.record.taken, "2024-05-01T13:45:09");
    assert_eq!(p.record.id, ID);
}

#[test]
fn taken_from_create_date_when_no_original() {
    let src = jpeg(&solid(16, 8, [90, 90, 90]), &[ascii(Tag::DateTimeDigitized, "2023:12:31 23:59:58")], None);
    assert_eq!(run(&src).record.taken, "2023-12-31T23:59:58");
}

#[test]
fn taken_from_file_time_when_no_exif_time() {
    let src = jpeg(&solid(16, 8, [90, 90, 90]), &[], None);
    let file_time = SystemTime::UNIX_EPOCH + Duration::from_secs(1_700_000_000);
    let p = process(&src, "IMG_1.jpg", file_time, &id()).expect("process");
    let local = jiff::Zoned::try_from(file_time).expect("zoned").strftime("%Y-%m-%dT%H:%M:%S").to_string();
    assert_eq!(p.record.taken, local);
    assert_eq!(identify(std::io::Cursor::new(&src), "IMG_1.jpg", file_time).expect("identify"), p.record.origin());
}

#[test]
fn invalid_exif_time_falls_through() {
    let src = jpeg(
        &solid(16, 8, [90, 90, 90]),
        &[ascii(Tag::DateTimeOriginal, "0000:00:00 00:00:00"), ascii(Tag::DateTimeDigitized, "2022:02:02 02:02:02")],
        None,
    );
    assert_eq!(run(&src).record.taken, "2022-02-02T02:02:02");
}

#[test]
fn identify_reads_time_name_and_camera_like_processing() {
    let src = jpeg(
        &solid(16, 8, [90, 90, 90]),
        &[ascii(Tag::DateTimeOriginal, "2024:05:01 13:45:09"), ascii(Tag::Make, " RICOH IMAGING "), ascii(Tag::Model, "RICOH GR III")],
        None,
    );
    let origin = identify(std::io::Cursor::new(&src), "DSC_0012.JPG", NO_FILE_TIME).expect("identify");
    assert_eq!(origin, run(&src).record.origin());
    assert_eq!(origin, Origin::new("2024-05-01T13:45:09", "dsc_0012.jpg", "RICOH IMAGING", "RICOH GR III"));
    assert_ne!(origin, Origin::new("2024-05-01T13:45:09", "dsc_0013.jpg", "RICOH IMAGING", "RICOH GR III"));
}

#[test]
fn four_sizes_for_large_photo() {
    let p = run(&jpeg(&solid(2100, 1000, [120, 60, 30]), &[], None));
    assert_eq!(p.record.sizes, vec![640, 960, 1280, 2048]);
    assert_eq!((p.record.width, p.record.height), (2100, 1000));
    assert_eq!(image_of(&p, 640).dimensions(), (640, 305));
    assert_eq!(image_of(&p, 960).dimensions(), (960, 457));
    assert_eq!(image_of(&p, 1280).dimensions(), (1280, 610));
    assert_eq!(image_of(&p, 2048).dimensions(), (2048, 975));
}

#[test]
fn small_photo_is_not_enlarged() {
    let p = run(&jpeg(&solid(800, 600, [120, 60, 30]), &[], None));
    assert_eq!(p.record.sizes, vec![640]);
    assert_eq!(image_of(&p, 640).dimensions(), (640, 480));

    let mid = run(&jpeg(&solid(700, 1000, [120, 60, 30]), &[], None));
    assert_eq!(mid.record.sizes, vec![640, 960]);
    assert_eq!(image_of(&mid, 960).dimensions(), (672, 960));

    let tiny = run(&jpeg(&solid(500, 300, [120, 60, 30]), &[], None));
    assert_eq!(tiny.record.sizes, vec![640]);
    assert_eq!(image_of(&tiny, 640).dimensions(), (500, 300));
}

#[test]
fn outputs_carry_no_metadata_even_with_gps_input() {
    let mut fields = gps_fields();
    fields.push(ascii(Tag::BodySerialNumber, "SN-123456"));
    fields.push(ascii(Tag::DateTimeOriginal, "2024:05:01 13:45:09"));
    let p = run(&jpeg(&solid(1400, 900, [10, 200, 90]), &fields, Some(adobe_rgb_icc())));
    assert_eq!(p.images.len(), 3);
    for (size, bytes) in &p.images {
        assert!(!webp_has_metadata(bytes), "{size}.webp has metadata");
        assert!(exif::Reader::new().read_from_container(&mut std::io::Cursor::new(bytes)).is_err());
        assert!(!bytes.windows(9).any(|w| w == b"SN-123456"));
    }
    let placeholder = base64::engine::general_purpose::STANDARD
        .decode(p.record.placeholder.trim_start_matches("data:image/webp;base64,"))
        .expect("base64");
    assert!(!webp_has_metadata(&placeholder));
}

fn riff(chunks: &[(&[u8; 4], Vec<u8>)]) -> Vec<u8> {
    let mut body = b"WEBP".to_vec();
    for (tag, data) in chunks {
        body.extend_from_slice(*tag);
        body.extend_from_slice(&u32::try_from(data.len()).expect("len").to_le_bytes());
        body.extend_from_slice(data);
        if data.len() % 2 == 1 {
            body.push(0);
        }
    }
    let mut out = b"RIFF".to_vec();
    out.extend_from_slice(&u32::try_from(body.len()).expect("len").to_le_bytes());
    out.extend(body);
    out
}

fn vp8_payload(webp: &[u8]) -> Vec<u8> {
    assert_eq!(&webp[12..16], b"VP8 ", "encoder output is a simple VP8 file");
    let len = u32::from_le_bytes(webp[16..20].try_into().expect("len")) as usize;
    webp[20..20 + len].to_vec()
}

fn vp8x(flags: u8) -> Vec<u8> {
    vec![flags, 0, 0, 0, 0, 0, 0, 0, 0, 0]
}

#[test]
fn metadata_check_catches_injected_chunks() {
    let p = run(&jpeg(&solid(700, 400, [10, 20, 30]), &[], None));
    let vp8 = vp8_payload(&p.images[0].1);
    assert!(!webp_has_metadata(&riff(&[(b"VP8 ", vp8.clone())])));
    assert!(!webp_has_metadata(&riff(&[(b"VP8X", vp8x(0)), (b"VP8 ", vp8.clone())])));
    assert!(!webp_has_metadata(&riff(&[(b"VP8X", vp8x(0x10)), (b"ALPH", vec![0; 3]), (b"VP8 ", vp8.clone())])));

    assert!(webp_has_metadata(&riff(&[(b"VP8X", vp8x(0x08)), (b"VP8 ", vp8.clone()), (b"EXIF", b"II*\0".to_vec())])));
    assert!(webp_has_metadata(&riff(&[(b"VP8X", vp8x(0)), (b"VP8 ", vp8.clone()), (b"EXIF", b"II*\0".to_vec())])));
    assert!(webp_has_metadata(&riff(&[(b"VP8X", vp8x(0x04)), (b"VP8 ", vp8.clone()), (b"XMP ", b"<x/>".to_vec())])));
    assert!(webp_has_metadata(&riff(&[(b"VP8X", vp8x(0x20)), (b"ICCP", vec![0; 4]), (b"VP8 ", vp8.clone())])));
    assert!(webp_has_metadata(&riff(&[(b"VP8 ", vp8.clone()), (b"zzzz", vec![1])])));
    assert!(webp_has_metadata(b"not a webp"));
    let mut truncated = riff(&[(b"VP8 ", vp8)]);
    truncated.truncate(truncated.len() - 5);
    assert!(webp_has_metadata(&truncated));
}

fn center(img: &image::DynamicImage) -> [u8; 3] {
    let px = img.to_rgb8().get_pixel(img.width() / 2, img.height() / 2).0;
    [px[0], px[1], px[2]]
}

#[test]
fn adobe_rgb_is_converted_to_srgb() {
    let color = [200, 100, 100];
    let tagged = run(&jpeg(&solid(700, 400, color), &[], Some(adobe_rgb_icc())));
    let untagged = run(&jpeg(&solid(700, 400, color), &[], None));
    let [tr, _, _] = center(&image_of(&tagged, 640));
    let [ur, ug, _] = center(&image_of(&untagged, 640));
    assert!(ur.abs_diff(200) <= 3 && ug.abs_diff(100) <= 3, "untagged stays put: {ur} {ug}");
    assert!(tr >= ur + 15, "wider-gamut red becomes more saturated in sRGB: {tr} vs {ur}");
}

#[test]
fn srgb_profile_is_left_as_is() {
    let srgb = lcms2::Profile::new_srgb().icc().expect("srgb icc");
    let p = run(&jpeg(&solid(700, 400, [200, 100, 100]), &[], Some(srgb)));
    let [r, g, b] = center(&image_of(&p, 640));
    assert!(r.abs_diff(200) <= 3 && g.abs_diff(100) <= 3 && b.abs_diff(100) <= 3, "{r} {g} {b}");
}

#[test]
fn orientation_six_rotates_clockwise() {
    let img = RgbImage::from_fn(40, 20, |x, _| if x < 20 { image::Rgb([255, 0, 0]) } else { image::Rgb([0, 0, 255]) });
    let p = run(&jpeg(&img, &[short(Tag::Orientation, 6)], None));
    assert_eq!((p.record.width, p.record.height), (20, 40));
    let out = image_of(&p, 640).to_rgb8();
    assert_eq!(out.dimensions(), (20, 40));
    let top = out.get_pixel(10, 5).0;
    let bottom = out.get_pixel(10, 35).0;
    assert!(top[0] > 200 && top[2] < 60, "top is red: {top:?}");
    assert!(bottom[2] > 200 && bottom[0] < 60, "bottom is blue: {bottom:?}");
}

#[test]
fn shooting_data_is_recorded() {
    let fields = [
        ascii(Tag::Make, "FUJIFILM"),
        ascii(Tag::Model, "X100V  "),
        ascii(Tag::LensModel, "23mm F2"),
        rational(Tag::FocalLength, 230, 10),
        short(Tag::FocalLengthIn35mmFilm, 35),
        rational(Tag::FNumber, 28, 10),
        rational(Tag::ExposureTime, 1, 250),
        short(Tag::PhotographicSensitivity, 400),
        srational(Tag::ExposureBiasValue, -1, 3),
    ];
    let r = run(&jpeg(&solid(64, 48, [50, 50, 50]), &fields, None)).record;
    assert_eq!(r.file, "DSC_0012.JPG");
    assert_eq!((r.make.as_str(), r.model.as_str()), ("FUJIFILM", "X100V"));
    assert_eq!(r.lens.as_deref(), Some("23mm F2"));
    assert_eq!(r.focal, Some(23.0));
    assert_eq!(r.focal35, Some(35));
    assert_eq!(r.aperture, Some(2.8));
    assert_eq!(r.shutter.as_deref(), Some("1/250"));
    assert_eq!(r.iso, Some(400));
    assert_eq!(r.ev, Some(-1.0 / 3.0));
    assert_eq!((r.title.as_str(), r.caption.as_str()), ("", ""));
}

#[test]
fn missing_shooting_data_is_null() {
    let r = run(&jpeg(&solid(64, 48, [50, 50, 50]), &[], None)).record;
    assert_eq!((r.make.as_str(), r.model.as_str()), ("", ""));
    assert_eq!((r.lens, r.focal, r.focal35, r.aperture), (None, None, None, None));
    assert_eq!((r.shutter, r.iso, r.ev), (None, None, None));
}

#[test]
fn shutter_matches_photos_mjs() {
    let cases = [
        (1.0 / 8000.0, "1/8000"),
        (1.0 / 250.0, "1/250"),
        (0.004, "1/250"),
        (1.0 / 60.0, "1/60"),
        (0.25, "1/4"),
        (0.3, "0.3s"),
        (1.0 / 3.0, "0.3s"),
        (0.5, "0.5s"),
        (1.0, "1s"),
        (1.3, "1.3s"),
        (2.0, "2s"),
        (30.0, "30s"),
    ];
    for (t, want) in cases {
        assert_eq!(shutter(t), want, "{t}");
    }
}

#[test]
fn focal_rounds_to_one_decimal() {
    assert_eq!(round_focal(23.0), 23.0);
    assert_eq!(round_focal(4.25), 4.3);
    assert_eq!(round_focal(18.04), 18.0);
    assert_eq!(round_focal(55.66), 55.7);
}

#[test]
fn placeholder_and_color_describe_the_photo() {
    let r = run(&jpeg(&solid(300, 200, [40, 120, 200]), &[], None)).record;
    let b64 = r.placeholder.strip_prefix("data:image/webp;base64,").expect("data uri");
    let tiny = decode(&base64::engine::general_purpose::STANDARD.decode(b64).expect("base64"));
    assert_eq!(tiny.dimensions(), (24, 16));
    let rgb: Vec<u8> = r
        .color
        .strip_prefix("rgb(")
        .and_then(|s| s.strip_suffix(')'))
        .expect("rgb()")
        .split(' ')
        .map(|n| n.parse().expect("channel"))
        .collect();
    assert!(rgb[0].abs_diff(40) <= 8 && rgb[1].abs_diff(120) <= 8 && rgb[2].abs_diff(200) <= 8, "{rgb:?}");
}

#[test]
fn rejects_non_images() {
    assert!(process(b"hello", "notes.txt", NO_FILE_TIME, &id()).is_err());
}

fn json_keys(record: &super::record::PhotoRecord) -> Vec<String> {
    let json = serde_json::to_string(record).expect("json");
    let value: serde_json::Value = serde_json::from_str(&json).expect("parse");
    let mut keys: Vec<(usize, String)> =
        value.as_object().expect("object").keys().map(|k| (json.find(&format!("\"{k}\":")).expect("key"), k.clone())).collect();
    keys.sort();
    keys.into_iter().map(|(_, k)| k).collect()
}

#[test]
fn record_fields_match_site_photo_type() {
    let ts = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../site/src/lib/photos.ts")).expect("photos.ts");
    let body = ts.split("export interface Photo {").nth(1).and_then(|s| s.split('}').next()).expect("Photo interface");
    let site: Vec<&str> = body.lines().filter_map(|l| l.trim().split_once(':')).map(|(name, _)| name).collect();
    let required: Vec<&str> = site.iter().copied().filter(|name| !name.ends_with('?')).collect();
    let every: Vec<&str> = site.iter().map(|name| name.trim_end_matches('?')).collect();

    assert_eq!(json_keys(&run(&jpeg(&solid(16, 8, [1, 2, 3]), &[], None)).record), required);
    let mut full = run(&comfy_png("tower")).record;
    full.focus = Some(super::record::Focus { x: 50, y: 20 });
    full.series = Some("taiwan".to_string());
    assert_eq!(json_keys(&full), every);
}

#[test]
fn transparent_png_keeps_alpha() {
    let img = image::RgbaImage::from_fn(200, 100, |x, _| if x < 100 { image::Rgba([0, 0, 0, 0]) } else { image::Rgba([0, 0, 255, 255]) });
    let p = run(&png_rgba(&img, Some(adobe_rgb_icc())));
    for (size, bytes) in &p.images {
        assert!(!webp_has_metadata(bytes), "{size}.webp has metadata");
    }
    let out = image_of(&p, 640);
    assert!(out.color().has_alpha(), "output keeps alpha");
    let out = out.to_rgba8();
    assert_eq!(out.get_pixel(5, 5).0[3], 0, "left stays transparent");
    let right = out.get_pixel(190, 50).0;
    assert!(right[3] == 255 && right[2] > 200 && right[0] < 60, "right is opaque blue: {right:?}");
    assert_eq!(p.record.color, "rgb(0 0 255)", "color ignores transparent pixels");
    let placeholder = base64::engine::general_purpose::STANDARD
        .decode(p.record.placeholder.trim_start_matches("data:image/webp;base64,"))
        .expect("base64");
    assert!(!webp_has_metadata(&placeholder));
}

#[test]
fn broken_rgb_profile_is_ignored() {
    let p = run(&jpeg(&solid(64, 48, [200, 100, 50]), &[], Some(broken_rgb_icc())));
    let [r, g, b] = center(&image_of(&p, 640));
    assert!(r.abs_diff(200) <= 3 && g.abs_diff(100) <= 3 && b.abs_diff(50) <= 3, "{r} {g} {b}");
}

#[test]
fn oversized_photo_is_rejected_before_decoding() {
    let err = process(&png_claiming_size(20_000, 20_000), "huge.png", NO_FILE_TIME, &id()).err().expect("rejected");
    assert!(err.to_string().contains("20000"), "{err}");
}

#[test]
#[ignore = "allocates ~1 GB; run with cargo test --release -- --ignored"]
fn large_16_bit_tiff_is_read() {
    let p = process(&tiff_rgb16(11_648, 8_736, [51_400, 25_700, 12_850]), "gfx.tif", NO_FILE_TIME, &id()).expect("process");
    assert_eq!((p.record.width, p.record.height), (11_648, 8_736));
}

#[test]
fn webp_exif_with_libvips_prefix_is_read() {
    let img = RgbImage::from_fn(40, 20, |x, _| if x < 20 { image::Rgb([255, 0, 0]) } else { image::Rgb([0, 0, 255]) });
    let plain = webp::Encoder::from_rgb(img.as_raw(), 40, 20).encode(90.0).to_vec();
    let canvas = |side: u32| (side - 1).to_le_bytes()[..3].to_vec();
    let mut vp8x = vec![0x08, 0, 0, 0];
    vp8x.extend(canvas(40));
    vp8x.extend(canvas(20));
    let mut exif = b"Exif\0\0".to_vec();
    exif.extend(exif_tiff(&[short(Tag::Orientation, 6), ascii(Tag::DateTimeOriginal, "2024:05:01 13:45:09")]));
    let src = riff(&[(b"VP8X", vp8x), (b"VP8 ", vp8_payload(&plain)), (b"EXIF", exif)]);
    let p = process(&src, "a.webp", NO_FILE_TIME, &id()).expect("process");
    assert_eq!((p.record.width, p.record.height), (20, 40));
    assert_eq!(p.record.taken, "2024-05-01T13:45:09");
    assert_eq!(identify(std::io::Cursor::new(&src), "a.webp", NO_FILE_TIME).expect("identify"), p.record.origin());
}

const FILE_TIME_SECS: u64 = 1_700_000_000;

fn local_stamp(time: SystemTime) -> String {
    jiff::Zoned::try_from(time).expect("zoned").strftime("%Y-%m-%dT%H:%M:%S").to_string()
}

#[test]
fn a_comfyui_png_is_a_render_with_only_its_prompt() {
    let file_time = SystemTime::UNIX_EPOCH + Duration::from_secs(FILE_TIME_SECS);
    let p = process(&comfy_png("  a lighthouse\nin fog "), "ComfyUI_00012_.png", file_time, &id()).expect("process");
    let r = &p.record;
    assert_eq!(r.render, Some(Render { tool: RenderTool::ComfyUI, prompt: "a lighthouse\nin fog".to_string() }));
    assert_eq!((r.make.as_str(), r.model.as_str()), ("ComfyUI", ""));
    assert_eq!((r.lens.clone(), r.focal, r.focal35, r.aperture, r.shutter.clone(), r.iso, r.ev), (None, None, None, None, None, None, None));
    assert_eq!(r.taken, local_stamp(file_time));
    assert_eq!((r.width, r.height), (24, 16));

    let json = serde_json::to_string_pretty(r).expect("json");
    let value: serde_json::Value = serde_json::from_str(&json).expect("parse");
    let render = value["render"].as_object().expect("render");
    assert_eq!(render.keys().collect::<Vec<_>>(), ["prompt", "tool"]);
    assert_eq!(render["tool"], "ComfyUI");
    for secret in COMFY_SECRETS {
        assert!(!json.contains(secret), "{secret} leaked: {json}");
        for (_, webp) in &p.images {
            assert!(!webp.windows(secret.len()).any(|w| w == secret.as_bytes()), "{secret} in webp");
            assert!(!webp_has_metadata(webp));
        }
    }
}

#[test]
fn a_plain_png_has_no_render_key() {
    let p = run(&png_rgba(&image::RgbaImage::from_pixel(8, 8, image::Rgba([1, 2, 3, 255])), None));
    assert_eq!(p.record.render, None);
    let json = serde_json::to_string(&p.record).expect("json");
    assert!(!json.contains("render"), "{json}");
}

#[test]
fn a_comfyui_png_without_a_prompt_is_refused_with_the_node_name() {
    let err = process(&comfy_png_with_node("easy positive"), "x.png", NO_FILE_TIME, &id()).err().expect("refused");
    assert!(matches!(err, ProcessError::NoPrompt(_)), "{err:?}");
    assert!(err.to_string().contains("easy positive"), "{err}");

    let err = identify(Cursor::new(comfy_png_with_node("easy positive")), "x.png", NO_FILE_TIME).expect_err("identify refuses");
    assert!(err.to_string().contains("easy positive"), "{err}");
}

#[test]
fn identify_gives_a_render_the_same_origin_as_processing() {
    let file_time = SystemTime::UNIX_EPOCH + Duration::from_secs(FILE_TIME_SECS);
    let bytes = comfy_png("tower");
    let origin = identify(Cursor::new(bytes.clone()), "ComfyUI_1.png", file_time).expect("identify");
    let record = process(&bytes, "ComfyUI_1.png", file_time, &id()).expect("process").record;
    assert_eq!(origin, record.origin());
    assert_eq!(origin, Origin::new(&local_stamp(file_time), "ComfyUI_1.png", "ComfyUI", ""));
}

#[test]
fn a_render_with_a_damaged_prompt_block_does_not_become_a_photo() {
    let file_time = SystemTime::UNIX_EPOCH + Duration::from_secs(FILE_TIME_SECS);
    let bytes = png_spliced(&[text_chunk("prompt", &comfy_graph("CLIPTextEncode", "tower"), false)], &[]);
    let origin = identify(Cursor::new(bytes.clone()), "ComfyUI_2.png", file_time).expect("identify");
    assert_eq!(origin, Origin::new(&local_stamp(file_time), "ComfyUI_2.png", "ComfyUI", ""));
    let record = process(&bytes, "ComfyUI_2.png", file_time, &id()).expect("process").record;
    assert_eq!(record.render, Some(Render { tool: RenderTool::ComfyUI, prompt: "tower".to_string() }));
}
