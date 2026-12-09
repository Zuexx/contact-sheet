use exif::{Field, In, Rational, SRational, Tag, Value};
use image::{ImageEncoder, RgbImage, codecs::jpeg::JpegEncoder};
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
    let mut plain = Vec::new();
    JpegEncoder::new_with_quality(&mut plain, 95)
        .write_image(img.as_raw(), img.width(), img.height(), image::ExtendedColorType::Rgb8)
        .expect("encode jpeg");
    let mut jpeg = Jpeg::from_bytes(Bytes::from(plain)).expect("parse jpeg");
    if !fields.is_empty() {
        let mut writer = exif::experimental::Writer::new();
        for f in fields {
            writer.push_field(f);
        }
        let mut tiff = std::io::Cursor::new(Vec::new());
        writer.write(&mut tiff, false).expect("write exif");
        jpeg.set_exif(Some(Bytes::from(tiff.into_inner())));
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
