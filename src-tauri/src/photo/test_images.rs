use exif::{Field, In, Rational, SRational, Tag, Value};
use image::codecs::{jpeg::JpegEncoder, png::PngEncoder, tiff::TiffEncoder};
use image::{ImageEncoder, RgbImage, RgbaImage};
use img_parts::{Bytes, ImageEXIF, ImageICC, jpeg::Jpeg};
use lcms2::{CIExyY, CIExyYTRIPLE, Profile, ToneCurve};

pub fn ascii(tag: Tag, s: &str) -> Field {
    Field { tag, ifd_num: In::PRIMARY, value: Value::Ascii(vec![s.as_bytes().to_vec()]) }
}

pub fn short(tag: Tag, v: u16) -> Field {
    Field { tag, ifd_num: In::PRIMARY, value: Value::Short(vec![v]) }
}

pub fn rational(tag: Tag, num: u32, denom: u32) -> Field {
    Field { tag, ifd_num: In::PRIMARY, value: Value::Rational(vec![Rational { num, denom }]) }
}

pub fn srational(tag: Tag, num: i32, denom: i32) -> Field {
    Field { tag, ifd_num: In::PRIMARY, value: Value::SRational(vec![SRational { num, denom }]) }
}

pub fn gps_fields() -> Vec<Field> {
    let dms = |d: u32, m: u32, s: u32| {
        Value::Rational(vec![Rational { num: d, denom: 1 }, Rational { num: m, denom: 1 }, Rational { num: s, denom: 1 }])
    };
    vec![
        ascii(Tag::GPSLatitudeRef, "N"),
        Field { tag: Tag::GPSLatitude, ifd_num: In::PRIMARY, value: dms(35, 39, 31) },
        ascii(Tag::GPSLongitudeRef, "E"),
        Field { tag: Tag::GPSLongitude, ifd_num: In::PRIMARY, value: dms(139, 42, 3) },
    ]
}

pub fn solid(width: u32, height: u32, rgb: [u8; 3]) -> RgbImage {
    RgbImage::from_pixel(width, height, image::Rgb(rgb))
}

pub fn jpeg(img: &RgbImage, fields: &[Field], icc: Option<Vec<u8>>) -> Vec<u8> {
    jpeg_with_exif(img, (!fields.is_empty()).then(|| exif_tiff(fields)), icc)
}

pub fn jpeg_with_thumbnail(img: &RgbImage, fields: &[Field], thumbnail: &[u8]) -> Vec<u8> {
    jpeg_with_exif(img, Some(exif_tiff_with_thumbnail(fields, Some(thumbnail))), None)
}

fn jpeg_with_exif(img: &RgbImage, exif: Option<Vec<u8>>, icc: Option<Vec<u8>>) -> Vec<u8> {
    let mut plain = Vec::new();
    JpegEncoder::new_with_quality(&mut plain, 95)
        .write_image(img.as_raw(), img.width(), img.height(), image::ExtendedColorType::Rgb8)
        .expect("encode jpeg");
    let mut jpeg = Jpeg::from_bytes(Bytes::from(plain)).expect("parse jpeg");
    if let Some(exif) = exif {
        jpeg.set_exif(Some(Bytes::from(exif)));
    }
    if let Some(icc) = icc {
        jpeg.set_icc_profile(Some(Bytes::from(icc)));
    }
    let mut out = Vec::new();
    jpeg.encoder().write_to(&mut out).expect("write jpeg");
    out
}

pub fn adobe_rgb_icc() -> Vec<u8> {
    let d65 = CIExyY { x: 0.3127, y: 0.3290, Y: 1.0 };
    let primaries = CIExyYTRIPLE {
        Red: CIExyY { x: 0.64, y: 0.33, Y: 1.0 },
        Green: CIExyY { x: 0.21, y: 0.71, Y: 1.0 },
        Blue: CIExyY { x: 0.15, y: 0.06, Y: 1.0 },
    };
    let gamma = ToneCurve::new(563.0 / 256.0);
    let profile = Profile::new_rgb(&d65, &primaries, &[&gamma, &gamma, &gamma]).expect("adobe rgb profile");
    profile.icc().expect("serialize icc")
}

pub fn png_rgba(img: &RgbaImage, icc: Option<Vec<u8>>) -> Vec<u8> {
    let mut out = Vec::new();
    let mut encoder = PngEncoder::new(&mut out);
    if let Some(icc) = icc {
        encoder.set_icc_profile(icc).expect("png icc");
    }
    encoder.write_image(img.as_raw(), img.width(), img.height(), image::ExtendedColorType::Rgba8).expect("encode png");
    out
}

pub fn png_claiming_size(width: u32, height: u32) -> Vec<u8> {
    let mut png = png_rgba(&RgbaImage::new(1, 1), None);
    png[16..20].copy_from_slice(&width.to_be_bytes());
    png[20..24].copy_from_slice(&height.to_be_bytes());
    let crc = crc32(&png[12..29]);
    png[29..33].copy_from_slice(&crc.to_be_bytes());
    png
}

fn crc32(bytes: &[u8]) -> u32 {
    let mut crc = !0u32;
    for &b in bytes {
        crc ^= u32::from(b);
        for _ in 0..8 {
            crc = if crc & 1 == 1 { (crc >> 1) ^ 0xEDB8_8320 } else { crc >> 1 };
        }
    }
    !crc
}

pub fn tiff_rgb16(width: u32, height: u32, rgb: [u16; 3]) -> Vec<u8> {
    let pixels: Vec<u16> = std::iter::repeat_n(rgb, (width * height) as usize).flatten().collect();
    let bytes: Vec<u8> = pixels.iter().flat_map(|v| v.to_ne_bytes()).collect();
    let mut out = std::io::Cursor::new(Vec::new());
    TiffEncoder::new(&mut out).write_image(&bytes, width, height, image::ExtendedColorType::Rgb16).expect("encode tiff");
    out.into_inner()
}

pub fn exif_tiff(fields: &[Field]) -> Vec<u8> {
    exif_tiff_with_thumbnail(fields, None)
}

fn exif_tiff_with_thumbnail(fields: &[Field], thumbnail: Option<&[u8]>) -> Vec<u8> {
    let mut writer = exif::experimental::Writer::new();
    for f in fields {
        writer.push_field(f);
    }
    if let Some(thumbnail) = thumbnail {
        writer.set_jpeg(thumbnail, In::THUMBNAIL);
    }
    let mut tiff = std::io::Cursor::new(Vec::new());
    writer.write(&mut tiff, false).expect("write exif");
    tiff.into_inner()
}

pub fn broken_rgb_icc() -> Vec<u8> {
    let mut profile = Profile::new_placeholder();
    profile.set_color_space(lcms2::ColorSpaceSignature::RgbData);
    profile.set_pcs(lcms2::ColorSpaceSignature::XYZData);
    profile.set_device_class(lcms2::ProfileClassSignature::DisplayClass);
    profile.icc().expect("serialize placeholder icc")
}

#[derive(Clone, Copy)]
pub enum TextKind {
    Text,
    Ztxt,
    Itxt,
    TextAfterImage,
}

pub fn png_with_text(keyword: &str, text: &str, kind: TextKind) -> Vec<u8> {
    let image = RgbImage::from_fn(24, 16, |x, y| image::Rgb([(x * 7 + y * 24 * 7) as u8, 90, 160]));
    png_image_with_text(&image, keyword, text, kind)
}

pub fn png_image_with_text(image: &RgbImage, keyword: &str, text: &str, kind: TextKind) -> Vec<u8> {
    let mut out = Vec::new();
    let mut encoder = png::Encoder::new(&mut out, image.width(), image.height());
    encoder.set_color(png::ColorType::Rgb);
    encoder.set_depth(png::BitDepth::Eight);
    match kind {
        TextKind::Text => encoder.add_text_chunk(keyword.to_string(), text.to_string()).expect("tEXt"),
        TextKind::Ztxt => encoder.add_ztxt_chunk(keyword.to_string(), text.to_string()).expect("zTXt"),
        TextKind::Itxt => encoder.add_itxt_chunk(keyword.to_string(), text.to_string()).expect("iTXt"),
        TextKind::TextAfterImage => {}
    }
    let mut writer = encoder.write_header().expect("png header");
    writer.write_image_data(image.as_raw()).expect("png data");
    if let TextKind::TextAfterImage = kind {
        writer.write_text_chunk(&png::text_metadata::TEXtChunk::new(keyword, text)).expect("late tEXt");
    }
    writer.finish().expect("png finish");
    out
}

pub const COMFY_SECRETS: [&str; 4] = ["NEGATIVE-WORDS", "secret-model.safetensors", "918273645", "euler_ancestral"];

pub fn comfy_graph(positive_class: &str, positive: &str) -> String {
    serde_json::json!({
        "4": { "class_type": "CheckpointLoaderSimple", "inputs": { "ckpt_name": COMFY_SECRETS[1] } },
        "6": { "class_type": positive_class, "inputs": { "text": positive, "clip": ["4", 1] } },
        "7": { "class_type": "CLIPTextEncode", "inputs": { "text": COMFY_SECRETS[0], "clip": ["4", 1] } },
        "3": { "class_type": "KSampler", "inputs": {
            "seed": 918_273_645, "sampler_name": COMFY_SECRETS[3], "model": ["4", 0], "positive": ["6", 0], "negative": ["7", 0]
        } }
    })
    .to_string()
}

pub fn comfy_png(positive: &str) -> Vec<u8> {
    png_with_text("prompt", &comfy_graph("CLIPTextEncode", positive), TextKind::Text)
}

pub fn comfy_png_with_node(class_type: &str) -> Vec<u8> {
    png_with_text("prompt", &comfy_graph(class_type, "x"), TextKind::Text)
}

pub fn png_chunk(kind: &[u8; 4], data: &[u8], crc_ok: bool) -> Vec<u8> {
    let mut hasher = crc32fast::Hasher::new();
    hasher.update(kind);
    hasher.update(data);
    let crc = hasher.finalize() ^ u32::from(!crc_ok);
    let length = u32::try_from(data.len()).expect("chunk length");
    [&length.to_be_bytes()[..], kind, data, &crc.to_be_bytes()].concat()
}

pub fn text_chunk(keyword: &str, text: &str, crc_ok: bool) -> Vec<u8> {
    png_chunk(b"tEXt", &[keyword.as_bytes(), b"\0", text.as_bytes()].concat(), crc_ok)
}

const IHDR_END: usize = 8 + 8 + 13 + 4;
const IEND_LEN: usize = 12;

pub fn png_spliced(before_image: &[Vec<u8>], after_image: &[Vec<u8>]) -> Vec<u8> {
    let plain = png_rgba(&RgbaImage::from_pixel(8, 8, image::Rgba([30, 60, 120, 255])), None);
    let iend = plain.len() - IEND_LEN;
    [&plain[..IHDR_END], &before_image.concat(), &plain[IHDR_END..iend], &after_image.concat(), &plain[iend..]].concat()
}

pub fn png_cut_inside_last_block(block: &[u8], keep: usize) -> Vec<u8> {
    let whole = png_spliced(&[], &[block.to_vec()]);
    let start = whole.len() - IEND_LEN - block.len();
    whole[..start + keep].to_vec()
}
