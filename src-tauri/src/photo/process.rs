use std::collections::HashMap;
use std::fmt;
use std::io::{BufRead, Cursor, Read, Seek, SeekFrom};
use std::time::SystemTime;

use base64::Engine;
use exif::{Exif, In, Tag, Value};
use fast_image_resize::{FilterType, ResizeAlg, ResizeOptions, Resizer};
use image::metadata::Orientation;
use image::{DynamicImage, GenericImageView, ImageDecoder, ImageFormat, ImageReader, Limits};
use lcms2::{ColorSpaceSignature, Intent, PixelFormat, Profile, Transform};

use super::heic;
use super::record::{Origin, PhotoRecord};
use super::render::{self, Render, RenderError};
use super::store::PhotoId;

const SIZES: [u32; 4] = [640, 960, 1280, 2048];
const QUALITY: f32 = 82.0;
const COLOR_SAMPLE: u32 = 64;
const PLACEHOLDER: u32 = 24;
const PLACEHOLDER_QUALITY: f32 = 40.0;
const VP8X_ALPHA_FLAG: u8 = 0x10;
const MAX_PIXELS: u64 = 0x3FFF * 0x3FFF;
const MAX_BYTES_PER_PIXEL: u64 = 8;
const VISIBLE_ALPHA: u8 = 128;
const LIBVIPS_EXIF_PREFIX: &[u8] = b"Exif\0\0";
const HEAD: u64 = 256;
const APPLE: &str = "Apple";
const PREVIEW: u32 = 320;
const PREVIEW_QUALITY: u8 = 80;
const COMFYUI: &str = "ComfyUI";

pub struct Processed {
    pub record: PhotoRecord,
    pub images: Vec<(u32, Vec<u8>)>,
}

#[derive(Debug)]
pub enum ProcessError {
    Unsupported,
    Decode(String),
    TooLarge { width: u32, height: u32 },
    Resize(String),
    NoPrompt(RenderError),
}

impl fmt::Display for ProcessError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let text = match self {
            Self::Unsupported => tr!("不支援的格式", "Unsupported format").to_string(),
            Self::Decode(e) => trf!("無法讀取這張照片：{e}", "Can't read this photo: {e}"),
            Self::TooLarge { width, height } => trf!(
                "照片太大（{width}×{height}），超過 2.68 億像素",
                "This photo is too large ({width}×{height}); the limit is 268 million pixels"
            ),
            Self::Resize(e) => trf!("無法縮放照片：{e}", "Can't resize the photo: {e}"),
            Self::NoPrompt(e) => trf!("讀不到 prompt：{e}", "Can't read the prompt: {e}"),
        };
        f.write_str(&text)
    }
}

pub fn process(bytes: &[u8], file_name: &str, fallback_time: SystemTime, id: &PhotoId) -> Result<Processed, ProcessError> {
    let render = render::from_png(Cursor::new(bytes)).map_err(ProcessError::NoPrompt)?;
    let decoded = decode(bytes)?;
    let exif = if render.is_some() { None } else { read_exif(bytes, decoded.exif.as_deref()) };
    let srgb = to_srgb(decoded.image, decoded.icc.as_deref());
    let oriented = if decoded.upright { srgb } else { orient(srgb, exif.as_ref()) };
    let (width, height) = oriented.dimensions();

    let mut sizes = Vec::new();
    let mut images = Vec::new();
    for size in SIZES {
        if size > width.max(height) && !sizes.is_empty() {
            break;
        }
        let resized = resize(&oriented, fit_inside(width, height, size, false))?;
        images.push((size, encode(&resized, QUALITY)));
        sizes.push(size);
    }

    let sample = resize(&oriented, fit_inside(width, height, COLOR_SAMPLE, true))?;
    let (sw, sh) = sample.dimensions();
    let tiny = resize(&sample, fit_inside(sw, sh, PLACEHOLDER, true))?;
    let placeholder =
        format!("data:image/webp;base64,{}", base64::engine::general_purpose::STANDARD.encode(encode(&tiny, PLACEHOLDER_QUALITY)));

    let taken = taken(exif.as_ref(), fallback_time);
    let shot = Shot::of(render.as_ref(), exif.as_ref());
    let record = PhotoRecord {
        id: id.as_str().to_string(),
        file: file_name.to_string(),
        taken,
        width,
        height,
        sizes,
        placeholder,
        color: dominant_color(&sample),
        make: shot.make,
        model: shot.model,
        lens: shot.lens,
        focal: shot.focal.map(round_focal),
        focal35: shot.focal35,
        aperture: shot.aperture,
        shutter: shot.exposure.map(shutter),
        iso: shot.iso,
        ev: shot.ev,
        title: String::new(),
        caption: String::new(),
        render,
        focus: None,
        series: None,
    };
    Ok(Processed { record, images })
}

pub fn identify<R: BufRead + Seek>(source: R, file_name: &str, fallback_time: SystemTime) -> Result<Origin, ProcessError> {
    identify_kind(source, file_name, fallback_time).map(|(origin, _)| origin)
}

pub fn identify_kind<R: BufRead + Seek>(
    mut source: R,
    file_name: &str,
    fallback_time: SystemTime,
) -> Result<(Origin, bool), ProcessError> {
    let io_err = |e: std::io::Error| ProcessError::Decode(e.to_string());
    if is_heif(&mut source).map_err(io_err)? {
        let mut bytes = Vec::new();
        source.read_to_end(&mut bytes).map_err(io_err)?;
        heic::dimensions(&bytes)?;
        let exif = exif::Reader::new().read_from_container(&mut Cursor::new(&bytes)).ok();
        let shot = Shot::read(exif.as_ref());
        return Ok((Origin::new(&taken(exif.as_ref(), fallback_time), file_name, &shot.make, &shot.model), false));
    }
    let reader = ImageReader::new(&mut source).with_guessed_format().map_err(io_err)?;
    let format = reader.format();
    if !format.is_some_and(is_supported) {
        return Err(ProcessError::Unsupported);
    }
    source.seek(SeekFrom::Start(0)).map_err(io_err)?;
    if format == Some(ImageFormat::Png) {
        let render = render::from_png(&mut source).map_err(ProcessError::NoPrompt)?;
        source.seek(SeekFrom::Start(0)).map_err(io_err)?;
        if let Some(render) = render {
            let shot = Shot::of(Some(&render), None);
            return Ok((Origin::new(&taken(None, fallback_time), file_name, &shot.make, &shot.model), true));
        }
    }
    let exif = match exif::Reader::new().read_from_container(&mut source) {
        Ok(exif) => Some(exif),
        Err(_) => {
            source.seek(SeekFrom::Start(0)).map_err(io_err)?;
            let reader = ImageReader::new(&mut source).with_guessed_format().map_err(io_err)?;
            let mut decoder = reader.into_decoder().map_err(|e| ProcessError::Decode(e.to_string()))?;
            decoder.exif_metadata().ok().flatten().and_then(|raw| exif_from_raw(&raw))
        }
    };
    let shot = Shot::read(exif.as_ref());
    Ok((Origin::new(&taken(exif.as_ref(), fallback_time), file_name, &shot.make, &shot.model), false))
}

pub fn embedded_thumbnail<R: BufRead + Seek>(mut source: R) -> Option<Vec<u8>> {
    let exif = exif::Reader::new().read_from_container(&mut source).ok()?;
    let at = |tag| exif.get_field(tag, In::THUMBNAIL).and_then(|f| f.value.get_uint(0)).and_then(|v| usize::try_from(v).ok());
    let start = at(Tag::JPEGInterchangeFormat)?;
    let jpeg = exif.buf().get(start..start.checked_add(at(Tag::JPEGInterchangeFormatLength)?)?)?;
    if !jpeg.starts_with(&[0xFF, 0xD8]) {
        return None;
    }
    if orientation(Some(&exif)).is_none() {
        return Some(jpeg.to_vec());
    }
    let upright = orient(image::load_from_memory_with_format(jpeg, ImageFormat::Jpeg).ok()?, Some(&exif)).into_rgb8();
    let mut out = Vec::new();
    image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, 85).encode_image(&upright).ok()?;
    Some(out)
}

pub fn preview(bytes: &[u8]) -> Option<Vec<u8>> {
    let decoded = decode(bytes).ok()?;
    let exif = if decoded.upright { None } else { read_exif(bytes, decoded.exif.as_deref()) };
    let (width, height) = decoded.image.dimensions();
    let (w, h) = fit_inside(width, height, PREVIEW, false);
    let small = if (w, h) == (width, height) {
        decoded.image
    } else {
        let mut small = DynamicImage::new(w, h, decoded.image.color());
        let options = ResizeOptions::new().resize_alg(ResizeAlg::Convolution(FilterType::Bilinear));
        Resizer::new().resize(&decoded.image, &mut small, &options).ok()?;
        small
    };
    let upright = orient(to_srgb(small, decoded.icc.as_deref()), exif.as_ref()).into_rgb8();
    let mut out = Vec::new();
    image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, PREVIEW_QUALITY).encode_image(&upright).ok()?;
    Some(out)
}

pub fn pixels<R: BufRead + Seek>(mut source: R) -> Result<u64, ProcessError> {
    let io_err = |e: std::io::Error| ProcessError::Decode(e.to_string());
    if is_heif(&mut source).map_err(io_err)? {
        let mut bytes = Vec::new();
        source.read_to_end(&mut bytes).map_err(io_err)?;
        let (width, height) = heic::dimensions(&bytes)?;
        return Ok(u64::from(width) * u64::from(height));
    }
    let reader = ImageReader::new(source).with_guessed_format().map_err(|e| ProcessError::Decode(e.to_string()))?;
    let (width, height) = reader.into_dimensions().map_err(|e| ProcessError::Decode(e.to_string()))?;
    Ok(u64::from(width) * u64::from(height))
}

fn is_heif<R: Read + Seek>(source: &mut R) -> std::io::Result<bool> {
    let mut head = Vec::new();
    source.by_ref().take(HEAD).read_to_end(&mut head)?;
    source.seek(SeekFrom::Start(0))?;
    Ok(heic::is_heif(&head))
}

pub fn lens_name(make: &str, lens: Option<String>) -> Option<String> {
    let lens = lens?;
    if make.trim() != APPLE {
        return Some(lens);
    }
    Some(iphone_lens(&lens).map_or(lens.clone(), str::to_string))
}

fn iphone_lens(lens: &str) -> Option<&str> {
    let words: Vec<&str> = lens.split(' ').collect();
    let [.., focal, aperture] = words.as_slice() else {
        return None;
    };
    let number = |s: &str| !s.is_empty() && s.parse::<f64>().is_ok_and(|v| v > 0.0) && s.chars().all(|c| c.is_ascii_digit() || c == '.');
    if !focal.strip_suffix("mm").is_some_and(number) || !aperture.strip_prefix("f/").is_some_and(number) {
        return None;
    }
    Some(&lens[lens.len() - focal.len() - 1 - aperture.len()..])
}

fn is_supported(format: ImageFormat) -> bool {
    matches!(format, ImageFormat::Jpeg | ImageFormat::Png | ImageFormat::Tiff | ImageFormat::WebP)
}

pub fn webp_has_metadata(webp: &[u8]) -> bool {
    only_image_chunks(webp) != Some(true)
}

fn only_image_chunks(webp: &[u8]) -> Option<bool> {
    let le32 = |at: usize| -> Option<usize> { Some(u32::from_le_bytes(webp.get(at..at + 4)?.try_into().ok()?) as usize) };
    if webp.get(0..4)? != b"RIFF" || webp.get(8..12)? != b"WEBP" || le32(4)?.checked_add(8)? != webp.len() {
        return Some(false);
    }
    let mut pos = 12;
    let mut has_image = false;
    while pos < webp.len() {
        let tag = webp.get(pos..pos + 4)?;
        let len = le32(pos + 4)?;
        let data = webp.get(pos + 8..(pos + 8).checked_add(len)?)?;
        match tag {
            b"VP8 " | b"VP8L" => has_image = true,
            b"ALPH" => {}
            b"VP8X" if data.first()? & !VP8X_ALPHA_FLAG == 0 => {}
            _ => return Some(false),
        }
        pos += 8 + len + len % 2;
    }
    Some(has_image && pos == webp.len())
}

pub fn shutter(seconds: f64) -> String {
    if seconds >= 0.3 {
        let tenths: f64 = format!("{seconds:.1}").parse().unwrap_or(seconds);
        format!("{tenths}s")
    } else {
        format!("1/{}", (1.0 / seconds).round())
    }
}

pub fn round_focal(mm: f64) -> f64 {
    (mm * 10.0).round() / 10.0
}

struct Decoded {
    image: DynamicImage,
    icc: Option<Vec<u8>>,
    exif: Option<Vec<u8>>,
    upright: bool,
}

fn decode(bytes: &[u8]) -> Result<Decoded, ProcessError> {
    if heic::is_heif(&bytes[..bytes.len().min(HEAD as usize)]) {
        let (width, height) = heic::dimensions(bytes)?;
        if u64::from(width) * u64::from(height) > MAX_PIXELS {
            return Err(ProcessError::TooLarge { width, height });
        }
        let heic::HeifImage { image, icc } = heic::decode(bytes)?;
        return Ok(Decoded { image, icc, exif: None, upright: true });
    }
    let err = |e: image::ImageError| ProcessError::Decode(e.to_string());
    let mut reader = ImageReader::new(Cursor::new(bytes)).with_guessed_format().map_err(|e| ProcessError::Decode(e.to_string()))?;
    let mut limits = Limits::default();
    limits.max_alloc = Some(MAX_PIXELS * MAX_BYTES_PER_PIXEL);
    reader.limits(limits);
    let mut decoder = reader.into_decoder().map_err(err)?;
    let (width, height) = decoder.dimensions();
    if u64::from(width) * u64::from(height) > MAX_PIXELS {
        return Err(ProcessError::TooLarge { width, height });
    }
    let icc = decoder.icc_profile().ok().flatten();
    let exif = decoder.exif_metadata().ok().flatten();
    let image = DynamicImage::from_decoder(decoder).map_err(err)?;
    let image = if image.color().has_alpha() {
        DynamicImage::ImageRgba8(image.into_rgba8())
    } else {
        DynamicImage::ImageRgb8(image.into_rgb8())
    };
    Ok(Decoded { image, icc, exif, upright: false })
}

fn read_exif(bytes: &[u8], from_decoder: Option<&[u8]>) -> Option<Exif> {
    exif::Reader::new().read_from_container(&mut Cursor::new(bytes)).ok().or_else(|| exif_from_raw(from_decoder?))
}

fn exif_from_raw(raw: &[u8]) -> Option<Exif> {
    let tiff = raw.strip_prefix(LIBVIPS_EXIF_PREFIX).unwrap_or(raw);
    exif::Reader::new().read_raw(tiff.to_vec()).ok()
}

fn to_srgb(mut image: DynamicImage, icc: Option<&[u8]>) -> DynamicImage {
    let Some(profile) = icc.and_then(|data| Profile::new_icc(data).ok()) else {
        return image;
    };
    if profile.color_space() != ColorSpaceSignature::RgbData {
        return image;
    }
    let srgb = Profile::new_srgb();
    match &mut image {
        DynamicImage::ImageRgb8(rgb) => {
            if let Ok(t) = Transform::<[u8; 3], [u8; 3]>::new(&profile, PixelFormat::RGB_8, &srgb, PixelFormat::RGB_8, Intent::Perceptual) {
                t.transform_in_place(rgb.as_chunks_mut::<3>().0);
            }
        }
        DynamicImage::ImageRgba8(rgba) => {
            if let Ok(t) = Transform::<[u8; 4], [u8; 4]>::new(&profile, PixelFormat::RGBA_8, &srgb, PixelFormat::RGBA_8, Intent::Perceptual) {
                t.transform_in_place(rgba.as_chunks_mut::<4>().0);
            }
        }
        _ => {}
    }
    image
}

fn orientation(exif: Option<&Exif>) -> Option<Orientation> {
    exif.and_then(|e| e.get_field(Tag::Orientation, In::PRIMARY))
        .and_then(|f| f.value.get_uint(0))
        .and_then(|v| u8::try_from(v).ok())
        .and_then(Orientation::from_exif)
        .filter(|o| *o != Orientation::NoTransforms)
}

fn orient(mut image: DynamicImage, exif: Option<&Exif>) -> DynamicImage {
    if let Some(o) = orientation(exif) {
        image.apply_orientation(o);
    }
    image
}

fn fit_inside(width: u32, height: u32, bound: u32, enlarge: bool) -> (u32, u32) {
    let long = width.max(height);
    if long == 0 || (long <= bound && !enlarge) {
        return (width, height);
    }
    let scale = |side: u32| -> u32 {
        let scaled = (u64::from(side) * u64::from(bound) + u64::from(long) / 2) / u64::from(long);
        u32::try_from(scaled).unwrap_or(bound).max(1)
    };
    (scale(width), scale(height))
}

fn resize(image: &DynamicImage, (width, height): (u32, u32)) -> Result<DynamicImage, ProcessError> {
    if image.dimensions() == (width, height) {
        return Ok(image.clone());
    }
    let mut dst = DynamicImage::new(width, height, image.color());
    let options = ResizeOptions::new().resize_alg(ResizeAlg::Convolution(FilterType::Lanczos3));
    Resizer::new().resize(image, &mut dst, &options).map_err(|e| ProcessError::Resize(e.to_string()))?;
    Ok(dst)
}

fn encode(image: &DynamicImage, quality: f32) -> Vec<u8> {
    match image {
        DynamicImage::ImageRgba8(rgba) => webp::Encoder::from_rgba(rgba.as_raw(), rgba.width(), rgba.height()),
        _ => webp::Encoder::from_rgb(image.as_bytes(), image.width(), image.height()),
    }
    .encode(quality)
    .to_vec()
}

fn dominant_color(sample: &DynamicImage) -> String {
    let mut buckets: HashMap<[u8; 3], (u32, [u64; 3])> = HashMap::new();
    for (_, _, image::Rgba([r, g, b, a])) in sample.pixels() {
        if a < VISIBLE_ALPHA {
            continue;
        }
        let px = image::Rgb([r, g, b]);
        let entry = buckets.entry(px.0.map(|c| c >> 4)).or_default();
        entry.0 += 1;
        for (sum, c) in entry.1.iter_mut().zip(px.0) {
            *sum += u64::from(c);
        }
    }
    let best = buckets.into_iter().max_by_key(|(key, (count, _))| (*count, std::cmp::Reverse(*key)));
    let [r, g, b] = best.map_or([0; 3], |(_, (count, sums))| sums.map(|s| s / u64::from(count.max(1))));
    format!("rgb({r} {g} {b})")
}

fn taken(exif: Option<&Exif>, fallback: SystemTime) -> String {
    const STAMP: &str = "%Y-%m-%dT%H:%M:%S";
    [Tag::DateTimeOriginal, Tag::DateTimeDigitized]
        .into_iter()
        .find_map(|tag| {
            let text = ascii(exif?, tag)?;
            jiff::civil::DateTime::strptime("%Y:%m:%d %H:%M:%S", &text).ok()
        })
        .or_else(|| jiff::Zoned::try_from(fallback).ok().map(|z| z.datetime()))
        .map_or_else(String::new, |t| t.strftime(STAMP).to_string())
}

fn ascii(exif: &Exif, tag: Tag) -> Option<String> {
    let Value::Ascii(values) = &exif.get_field(tag, In::PRIMARY)?.value else {
        return None;
    };
    let text = String::from_utf8_lossy(values.first()?).trim_matches(|c: char| c == '\0' || c.is_whitespace()).to_string();
    (!text.is_empty()).then_some(text)
}

fn number(exif: &Exif, tag: Tag) -> Option<f64> {
    let value = match &exif.get_field(tag, In::PRIMARY)?.value {
        Value::Rational(v) => v.first()?.to_f64(),
        Value::SRational(v) => v.first()?.to_f64(),
        other => f64::from(other.get_uint(0)?),
    };
    value.is_finite().then_some(value)
}

fn uint(exif: &Exif, tag: Tag) -> Option<u32> {
    exif.get_field(tag, In::PRIMARY)?.value.get_uint(0)
}

#[derive(Default)]
struct Shot {
    make: String,
    model: String,
    lens: Option<String>,
    focal: Option<f64>,
    focal35: Option<u32>,
    aperture: Option<f64>,
    exposure: Option<f64>,
    iso: Option<u32>,
    ev: Option<f64>,
}

impl Shot {
    fn of(render: Option<&Render>, exif: Option<&Exif>) -> Self {
        match render {
            Some(_) => Self { make: COMFYUI.to_string(), ..Self::default() },
            None => Self::read(exif),
        }
    }

    fn read(exif: Option<&Exif>) -> Self {
        let Some(e) = exif else {
            return Self::default();
        };
        let positive = |v: f64| (v > 0.0).then_some(v);
        let make = ascii(e, Tag::Make).unwrap_or_default();
        Self {
            lens: lens_name(&make, ascii(e, Tag::LensModel)),
            make,
            model: ascii(e, Tag::Model).unwrap_or_default(),
            focal: number(e, Tag::FocalLength).and_then(positive),
            focal35: uint(e, Tag::FocalLengthIn35mmFilm).filter(|&v| v > 0),
            aperture: number(e, Tag::FNumber).and_then(positive),
            exposure: number(e, Tag::ExposureTime).and_then(positive),
            iso: uint(e, Tag::PhotographicSensitivity),
            ev: number(e, Tag::ExposureBiasValue),
        }
    }
}
