#[path = "../src/photo/test_images.rs"]
#[allow(dead_code)]
mod test_images;

use exif::Tag;
use image::RgbImage;
use std::path::{Path, PathBuf};
use std::process::Command;
use test_images::{ascii, gps_fields, jpeg, rational, short};

const DISPLAY_P3: &str = "/System/Library/ColorSync/Profiles/Display P3.icc";
const EXIF_ORIENTATION_6: [u8; 10] = [0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, 0x06];

const RED: [u8; 3] = [230, 30, 30];
const GREEN: [u8; 3] = [30, 200, 40];
const BLUE: [u8; 3] = [30, 60, 220];
const YELLOW: [u8; 3] = [240, 210, 40];
const GREY: [u8; 3] = [128, 128, 128];

fn corners() -> RgbImage {
    RgbImage::from_fn(300, 200, |x, y| {
        let block = match (x < 60, x >= 240, y < 60, y >= 140) {
            (true, _, true, _) => RED,
            (_, true, true, _) => GREEN,
            (true, _, _, true) => BLUE,
            (_, true, _, true) => YELLOW,
            _ => GREY,
        };
        image::Rgb(block)
    })
}

fn source_jpeg(orientation: u16) -> Vec<u8> {
    let mut fields = vec![
        ascii(Tag::Make, "Apple"),
        ascii(Tag::Model, "iPhone 15 Pro"),
        ascii(Tag::LensModel, "iPhone 15 Pro back triple camera 6.765mm f/1.78"),
        ascii(Tag::DateTimeOriginal, "2026:12:01 09:15:30"),
        short(Tag::Orientation, orientation),
        rational(Tag::FocalLength, 6765, 1000),
        rational(Tag::FNumber, 178, 100),
        rational(Tag::ExposureTime, 1, 120),
        short(Tag::PhotographicSensitivity, 80),
    ];
    fields.extend(gps_fields());
    let icc = std::fs::read(DISPLAY_P3).expect("read Display P3 profile");
    jpeg(&corners(), &fields, Some(icc))
}

fn sips_heic(jpeg: &[u8], work: &Path, name: &str) -> Vec<u8> {
    let input = work.join(format!("{name}.jpg"));
    let output = work.join(format!("{name}.heic"));
    std::fs::write(&input, jpeg).expect("write source jpeg");
    let status = Command::new("sips")
        .args(["-s", "format", "heic"])
        .arg(&input)
        .arg("--out")
        .arg(&output)
        .stdout(std::process::Stdio::null())
        .status()
        .expect("run sips (macOS only)");
    assert!(status.success(), "sips failed");
    std::fs::read(&output).expect("read heic")
}

fn exif_orientation_to_1(heic: &[u8]) -> Vec<u8> {
    let at = heic
        .windows(EXIF_ORIENTATION_6.len())
        .position(|w| w == EXIF_ORIENTATION_6)
        .expect("EXIF Orientation 6 entry");
    assert!(
        heic[at + 1..].windows(EXIF_ORIENTATION_6.len()).all(|w| w != EXIF_ORIENTATION_6),
        "more than one Orientation entry"
    );
    let mut out = heic.to_vec();
    out[at + 9] = 1;
    out
}

fn main() {
    let out = std::env::args()
        .nth(1)
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/heic"));
    std::fs::create_dir_all(&out).expect("create dir");
    let work = tempfile::tempdir().expect("temp dir");
    let landscape = sips_heic(&source_jpeg(1), work.path(), "landscape");
    let portrait = sips_heic(&source_jpeg(6), work.path(), "portrait");
    let irot_only = exif_orientation_to_1(&portrait);
    let broken = landscape[..landscape.len() / 2].to_vec();
    for (name, bytes) in [
        ("landscape.heic", &landscape),
        ("portrait.heic", &portrait),
        ("irot-only.heic", &irot_only),
        ("broken.heic", &broken),
    ] {
        std::fs::write(out.join(name), bytes).expect("write fixture");
    }
}
