#[path = "../src/photo/test_images.rs"]
#[allow(dead_code)]
mod test_images;

use exif::Tag;
use image::RgbImage;
use test_images::{TextKind, ascii, comfy_graph, gps_fields, jpeg, jpeg_with_thumbnail, png_image_with_text, rational, short, solid};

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

const RENDER_PROMPT: &str = "a lighthouse in fog, cinematic light\n\nsecond paragraph";

fn gradient(from: [u8; 3], to: [u8; 3]) -> RgbImage {
    gradient_sized(from, to, 1500, 1000)
}

fn gradient_sized(from: [u8; 3], to: [u8; 3], w: u32, h: u32) -> RgbImage {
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

    let renders = out.join("renders");
    std::fs::create_dir_all(&renders).expect("create renders dir");
    let render = gradient_sized([58, 29, 92], [242, 184, 107], 768, 1152);
    let prompt = comfy_graph("CLIPTextEncode", RENDER_PROMPT);
    std::fs::write(renders.join("ComfyUI_00001_.png"), png_image_with_text(&render, "prompt", &prompt, TextKind::Text)).expect("write render");
    let unknown = comfy_graph("easy positive", RENDER_PROMPT);
    std::fs::write(renders.join("ComfyUI_00002_.png"), png_image_with_text(&render, "prompt", &unknown, TextKind::Text)).expect("write unreadable render");
}
