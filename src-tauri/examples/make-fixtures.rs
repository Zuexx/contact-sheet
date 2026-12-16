#[path = "../src/photo/test_images.rs"]
#[allow(dead_code)]
mod test_images;

use exif::Tag;
use image::RgbImage;
use test_images::{ascii, gps_fields, jpeg, jpeg_with_thumbnail, rational, short, solid};

struct Shot {
    file: &'static str,
    taken: &'static str,
    make: &'static str,
    model: &'static str,
    from: [u8; 3],
    to: [u8; 3],
    thumbnail: bool,
}

const SHOTS: [Shot; 4] = [
    Shot { file: "R0001201.JPG", taken: "2026:11:30 16:42:10", make: "RICOH", model: "RICOH GR III", from: [107, 90, 72], to: [44, 38, 32], thumbnail: false },
    Shot { file: "R0001208.JPG", taken: "2026:11:30 16:55:02", make: "RICOH", model: "RICOH GR III", from: [61, 74, 82], to: [27, 33, 38], thumbnail: false },
    Shot { file: "DJI_0042.JPG", taken: "2026:11:21 18:33:05", make: "DJI", model: "FC8482", from: [110, 79, 92], to: [38, 26, 32], thumbnail: true },
    Shot { file: "DJI_0045.JPG", taken: "2026:11:21 18:41:20", make: "DJI", model: "FC8482", from: [154, 103, 72], to: [46, 29, 18], thumbnail: false },
];

fn gradient(from: [u8; 3], to: [u8; 3]) -> RgbImage {
    let (w, h) = (1500u32, 1000u32);
    RgbImage::from_fn(w, h, |x, y| {
        let t = (x as f32 / w as f32) * 0.6 + (y as f32 / h as f32) * 0.4;
        let mix = |i: usize| (f32::from(from[i]) * (1.0 - t) + f32::from(to[i]) * t) as u8;
        image::Rgb([mix(0), mix(1), mix(2)])
    })
}

fn main() {
    let out = std::path::PathBuf::from(std::env::args().nth(1).expect("usage: make-fixtures <dir>"));
    std::fs::create_dir_all(&out).expect("create dir");
    for shot in &SHOTS {
        let mut fields = vec![
            ascii(Tag::Make, shot.make),
            ascii(Tag::Model, shot.model),
            ascii(Tag::DateTimeOriginal, shot.taken),
            rational(Tag::FocalLength, 183, 10),
            rational(Tag::FNumber, 56, 10),
            rational(Tag::ExposureTime, 1, 500),
            short(Tag::PhotographicSensitivity, 200),
        ];
        fields.extend(gps_fields());
        let image = gradient(shot.from, shot.to);
        let bytes = if shot.thumbnail {
            jpeg_with_thumbnail(&image, &fields, &jpeg(&solid(160, 120, shot.from), &[], None))
        } else {
            jpeg(&image, &fields, None)
        };
        std::fs::write(out.join(shot.file), bytes).expect("write jpeg");
    }
    std::fs::write(out.join("IMG_2231.HEIC"), include_bytes!("../tests/fixtures/heic/portrait.heic")).expect("write heic");
    std::fs::write(out.join("IMG_2231.MOV"), b"\0\0\0\x14ftypqt  \0\0\0\0qt  ").expect("write movie");
}
