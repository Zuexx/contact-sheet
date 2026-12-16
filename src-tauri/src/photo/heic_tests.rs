use std::io::Cursor;
use std::time::SystemTime;

use image::{DynamicImage, GenericImageView};

use super::heic;
use super::process::{ProcessError, Processed, identify, lens_name, pixels, process, webp_has_metadata};
use super::record::Origin;
use super::store::PhotoId;

const ID: &str = "3f2b8c1e-9a4d-4e7f-8b21-6c0d5e9a1f47";
const RED: [u8; 3] = [251, 0, 0];
const GREEN: [u8; 3] = [0, 204, 0];
const BLUE: [u8; 3] = [17, 61, 229];
const YELLOW: [u8; 3] = [248, 209, 1];
const CHANNEL_TOLERANCE: i32 = 4;

fn fixture(name: &str) -> Vec<u8> {
    std::fs::read(std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/heic").join(name)).expect("read fixture")
}

fn ftyp(major: &[u8; 4], compatible: &[&[u8; 4]]) -> Vec<u8> {
    let size = 16 + 4 * compatible.len();
    let mut out = Vec::new();
    out.extend_from_slice(&u32::try_from(size).expect("size").to_be_bytes());
    out.extend_from_slice(b"ftyp");
    out.extend_from_slice(major);
    out.extend_from_slice(&[0, 0, 0, 0]);
    for brand in compatible {
        out.extend_from_slice(brand.as_slice());
    }
    out
}

fn run(name: &str) -> Processed {
    process(&fixture(name), "IMG_0001.HEIC", SystemTime::UNIX_EPOCH, &PhotoId::parse(ID).expect("id")).expect("process")
}

fn full_size(p: &Processed) -> DynamicImage {
    let (_, webp) = p.images.first().expect("an image");
    image::load_from_memory_with_format(webp, image::ImageFormat::WebP).expect("decode webp")
}

fn mean_around(img: &DynamicImage, cx: u32, cy: u32) -> [u8; 3] {
    let mut sum = [0u32; 3];
    let mut n = 0;
    for y in cy - 5..cy + 5 {
        for x in cx - 5..cx + 5 {
            let px = img.get_pixel(x, y);
            for c in 0..3 {
                sum[c] += u32::from(px[c]);
            }
            n += 1;
        }
    }
    sum.map(|s| u8::try_from(s / n).expect("mean fits"))
}

fn assert_close(actual: [u8; 3], expected: [u8; 3], corner: &str) {
    let off = (0..3).any(|c| (i32::from(actual[c]) - i32::from(expected[c])).abs() > CHANNEL_TOLERANCE);
    assert!(!off, "{corner}: {actual:?} is not within {CHANNEL_TOLERANCE} of {expected:?}");
}

fn assert_corners(img: &DynamicImage, [tl, tr, bl, br]: [[u8; 3]; 4]) {
    let (w, h) = img.dimensions();
    assert_close(mean_around(img, 30, 30), tl, "top left");
    assert_close(mean_around(img, w - 30, 30), tr, "top right");
    assert_close(mean_around(img, 30, h - 30), bl, "bottom left");
    assert_close(mean_around(img, w - 30, h - 30), br, "bottom right");
}

#[test]
fn heif_is_recognised_by_its_brands() {
    for brand in [b"heic", b"heix", b"heim", b"heis", b"mif1", b"msf1"] {
        assert!(heic::is_heif(&ftyp(brand, &[])), "major {brand:?}");
        assert!(heic::is_heif(&ftyp(b"zzzz", &[brand])), "compatible {brand:?}");
    }
    assert!(heic::is_heif(&fixture("landscape.heic")));
}

#[test]
fn other_iso_files_are_not_heif() {
    assert!(!heic::is_heif(&ftyp(b"qt  ", &[b"qt  "])));
    assert!(!heic::is_heif(&ftyp(b"avif", &[b"avif", b"miaf"])));
    assert!(!heic::is_heif(&ftyp(b"avif", &[b"mif1", b"avif", b"miaf"])));
    assert!(!heic::is_heif(&ftyp(b"avis", &[b"msf1", b"avis", b"miaf"])));
    assert!(!heic::is_heif(&ftyp(b"mif1", &[b"avif"])));
    assert!(!heic::is_heif(&fixture("corners.avif")));
    assert!(!heic::is_heif(&ftyp(b"isom", &[b"iso2", b"mp41"])));
    assert!(!heic::is_heif(b"\0\0\0\x18"));
    assert!(!heic::is_heif(b""));
    assert!(!heic::is_heif(&ftyp(b"heic", &[])[..10]));
}

#[test]
fn avif_is_unsupported() {
    let result = process(&fixture("corners.avif"), "corners.avif", SystemTime::UNIX_EPOCH, &PhotoId::parse(ID).expect("id"));
    assert!(matches!(result, Err(ProcessError::Decode(_) | ProcessError::Unsupported)), "{:?}", result.as_ref().map(|p| &p.record));
}

#[test]
fn compatible_brands_past_the_ftyp_box_are_ignored() {
    let mut bytes = ftyp(b"zzzz", &[]);
    bytes.extend_from_slice(b"mif1");
    assert!(!heic::is_heif(&bytes));
}

#[test]
fn identify_reads_the_iphone_exif() {
    let origin = identify(Cursor::new(fixture("landscape.heic")), "IMG_0001.HEIC", SystemTime::UNIX_EPOCH).expect("identify");
    assert_eq!(origin, Origin::new("2026-12-01T09:15:30", "IMG_0001.HEIC", "Apple", "iPhone 15 Pro"));
}

#[test]
fn identify_does_not_care_about_the_extension() {
    let origin = identify(Cursor::new(fixture("landscape.heic")), "renamed.jpg", SystemTime::UNIX_EPOCH).expect("identify");
    assert_eq!(origin, Origin::new("2026-12-01T09:15:30", "renamed.jpg", "Apple", "iPhone 15 Pro"));
}

#[test]
fn irot_only_and_portrait_are_the_same_photo() {
    let of = |name| identify(Cursor::new(fixture(name)), "IMG_0001.HEIC", SystemTime::UNIX_EPOCH).expect("identify");
    assert_eq!(of("irot-only.heic"), of("portrait.heic"));
}

#[test]
fn landscape_keeps_its_size_and_corners() {
    let p = run("landscape.heic");
    assert_eq!((p.record.width, p.record.height), (300, 200));
    assert_corners(&full_size(&p), [RED, GREEN, BLUE, YELLOW]);
}

#[test]
fn portrait_is_turned_upright_once() {
    let p = run("portrait.heic");
    assert_eq!((p.record.width, p.record.height), (200, 300));
    assert_corners(&full_size(&p), [BLUE, RED, YELLOW, GREEN]);
}

#[test]
fn orientation_comes_from_irot_not_exif() {
    let p = run("irot-only.heic");
    assert_eq!((p.record.width, p.record.height), (200, 300));
    assert_corners(&full_size(&p), [BLUE, RED, YELLOW, GREEN]);
}

#[test]
fn the_primary_image_is_used_even_when_it_is_not_the_first() {
    let p = run("two-primary-second.heic");
    let img = full_size(&p);
    let (w, h) = img.dimensions();
    for (x, y) in [(30, 30), (w - 30, 30), (30, h - 30), (w - 30, h - 30)] {
        let [r, g, b] = mean_around(&img, x, y);
        assert!(r.abs_diff(g) <= 8 && g.abs_diff(b) <= 8, "({x}, {y}) is {:?}, not the grey primary image", [r, g, b]);
    }
}

#[test]
fn transparent_heic_keeps_its_alpha_like_png() {
    let of = |name: &str| {
        let p = process(&fixture(name), name, SystemTime::UNIX_EPOCH, &PhotoId::parse(ID).expect("id")).expect("process");
        full_size(&p).into_rgba8()
    };
    let (heic, png) = (of("rgba.heic"), of("rgba.png"));
    assert_eq!(heic.dimensions(), png.dimensions());
    let (w, h) = heic.dimensions();
    for (x, y) in [(30, 30), (30, h - 30)] {
        assert_eq!((heic.get_pixel(x, y)[3], png.get_pixel(x, y)[3]), (0, 0), "({x}, {y}) should be transparent");
    }
    for (x, y) in [(w - 30, 30), (w - 30, h - 30)] {
        let (a, b) = (heic.get_pixel(x, y), png.get_pixel(x, y));
        assert_eq!(a[3], 255, "({x}, {y}) should be opaque");
        assert_close([a[0], a[1], a[2]], [b[0], b[1], b[2]], "opaque half");
    }
}

#[test]
fn iphone_shooting_data_is_recorded_with_a_short_lens() {
    let r = run("landscape.heic").record;
    assert_eq!(r.taken, "2026-12-01T09:15:30");
    assert_eq!((r.make.as_str(), r.model.as_str()), ("Apple", "iPhone 15 Pro"));
    assert_eq!(r.lens.as_deref(), Some("6.765mm f/1.78"));
    assert_eq!(r.focal, Some(6.8));
    assert_eq!(r.aperture, Some(1.78));
    assert_eq!(r.shutter.as_deref(), Some("1/120"));
    assert_eq!(r.iso, Some(80));
}

#[test]
fn heic_outputs_carry_no_metadata() {
    let p = run("portrait.heic");
    assert!(!p.images.is_empty());
    for (size, webp) in &p.images {
        assert!(!webp_has_metadata(webp), "{size} carries metadata");
    }
}

#[test]
fn broken_heic_is_a_decode_error() {
    let result = process(&fixture("broken.heic"), "IMG_0001.HEIC", SystemTime::UNIX_EPOCH, &PhotoId::parse(ID).expect("id"));
    assert!(matches!(result, Err(ProcessError::Decode(_))), "{:?}", result.err());
}

#[test]
fn pixels_and_dimensions_are_upright() {
    assert_eq!(pixels(Cursor::new(fixture("portrait.heic"))).expect("pixels"), 60_000);
    assert_eq!(heic::dimensions(&fixture("landscape.heic")).expect("dimensions"), (300, 200));
    assert_eq!(heic::dimensions(&fixture("portrait.heic")).expect("dimensions"), (200, 300));
    assert_eq!(heic::dimensions(&fixture("irot-only.heic")).expect("dimensions"), (200, 300));
}

#[test]
fn iphone_lenses_keep_only_focal_length_and_aperture() {
    let apple = |lens: &str| lens_name("Apple", Some(lens.to_string()));
    assert_eq!(apple("iPhone 15 Pro back triple camera 6.765mm f/1.78").as_deref(), Some("6.765mm f/1.78"));
    assert_eq!(apple("iPhone 15 Pro front camera 2.69mm f/1.9").as_deref(), Some("2.69mm f/1.9"));
    assert_eq!(apple("iPhone 8 back camera 3.99mm f/1.8").as_deref(), Some("3.99mm f/1.8"));
    assert_eq!(apple("iPhone 13 back dual wide camera 5.1mm f/1.6").as_deref(), Some("5.1mm f/1.6"));
    assert_eq!(apple("iPhone 11 back dual wide camera 1.54mm f/2.4").as_deref(), Some("1.54mm f/2.4"));
    assert_eq!(apple("f/2.2").as_deref(), Some("f/2.2"));
    assert_eq!(apple("iPhone 15 Pro back camera").as_deref(), Some("iPhone 15 Pro back camera"));
    assert_eq!(apple("6.765mm f/1.78 extra").as_deref(), Some("6.765mm f/1.78 extra"));
    assert_eq!(lens_name("RICOH IMAGING", Some("GR LENS 18.3mm F2.8".to_string())).as_deref(), Some("GR LENS 18.3mm F2.8"));
    assert_eq!(lens_name("Canon", Some("iPhone 15 Pro back triple camera 6.765mm f/1.78".to_string())).as_deref(), Some("iPhone 15 Pro back triple camera 6.765mm f/1.78"));
    assert_eq!(lens_name("Apple", None), None);
}

#[cfg(not(any(target_os = "macos", windows)))]
#[test]
fn heic_is_unsupported_elsewhere() {
    assert!(matches!(heic::decode(&fixture("landscape.heic")), Err(ProcessError::Unsupported)));
    assert!(matches!(heic::dimensions(&fixture("landscape.heic")), Err(ProcessError::Unsupported)));
}
