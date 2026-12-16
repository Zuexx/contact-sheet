use super::{HeifImage, decode_error};
use crate::photo::process::ProcessError;
use image::metadata::Orientation;
use image::{DynamicImage, RgbImage, RgbaImage};
use objc2_core_foundation::{CFData, CFDictionary, CFNumber, CFRetained, CFString, CFType, CGPoint, CGRect, CGSize};
use objc2_core_graphics::{
    CGBitmapContextCreate, CGColorSpace, CGColorSpaceModel, CGContext, CGImage, CGImageAlphaInfo, CGImageByteOrderInfo, kCGColorSpaceSRGB,
};
use objc2_image_io::{CGImageSource, kCGImagePropertyOrientation, kCGImagePropertyPixelHeight, kCGImagePropertyPixelWidth};

const BYTES_PER_PIXEL: usize = 4;

struct Source {
    source: CFRetained<CGImageSource>,
    primary: usize,
    width: u32,
    height: u32,
    orientation: Orientation,
}

impl Source {
    fn open(bytes: &[u8]) -> Result<Self, ProcessError> {
        let data = CFData::from_bytes(bytes);
        // SAFETY: `data` is a valid CFData that the source retains; no options dictionary is passed.
        let source = unsafe { CGImageSource::with_data(&data, None) }.ok_or_else(|| decode_error("ImageIO can't open this file"))?;
        // SAFETY: `source` is a valid image source.
        if unsafe { source.count() } == 0 {
            return Err(decode_error("ImageIO found no image"));
        }
        // SAFETY: `source` is a valid image source with at least one image.
        let primary = unsafe { source.primary_image_index() };
        // SAFETY: ImageIO returns an existing index as the primary one, and no options dictionary is passed.
        let properties = unsafe { source.properties_at_index(primary, None) }.ok_or_else(|| decode_error("ImageIO found no properties"))?;
        // SAFETY: image properties are documented as a dictionary keyed by CFString.
        let properties: CFRetained<CFDictionary<CFString, CFType>> = unsafe { CFRetained::cast_unchecked(properties) };
        let number = |key: &CFString| properties.get(key).and_then(|v| v.downcast_ref::<CFNumber>().and_then(|n| n.as_i64()));
        // SAFETY: the property keys are immutable CFString constants exported by ImageIO.
        let (width, height, orientation) =
            unsafe { (number(kCGImagePropertyPixelWidth), number(kCGImagePropertyPixelHeight), number(kCGImagePropertyOrientation)) };
        let to_u32 = |v: Option<i64>| v.and_then(|v| u32::try_from(v).ok()).ok_or_else(|| decode_error("ImageIO reported no size"));
        let orientation = orientation
            .and_then(|v| u8::try_from(v).ok())
            .and_then(Orientation::from_exif)
            .unwrap_or(Orientation::NoTransforms);
        Ok(Self { source, primary, width: to_u32(width)?, height: to_u32(height)?, orientation })
    }

    fn upright_size(&self) -> (u32, u32) {
        if turns_sideways(self.orientation) { (self.height, self.width) } else { (self.width, self.height) }
    }
}

fn turns_sideways(orientation: Orientation) -> bool {
    matches!(orientation, Orientation::Rotate90 | Orientation::Rotate270 | Orientation::Rotate90FlipH | Orientation::Rotate270FlipH)
}

pub fn dimensions(bytes: &[u8]) -> Result<(u32, u32), ProcessError> {
    Ok(Source::open(bytes)?.upright_size())
}

pub fn decode(bytes: &[u8]) -> Result<HeifImage, ProcessError> {
    let source = Source::open(bytes)?;
    // SAFETY: `primary` came from ImageIO for this source and no options dictionary is passed.
    let image = unsafe { source.source.image_at_index(source.primary, None) }.ok_or_else(|| decode_error("ImageIO can't decode this image"))?;
    let space = CGImage::color_space(Some(&image));
    let rgb_space = space.filter(|s| CGColorSpace::model(Some(s)) == CGColorSpaceModel::RGB);
    let (pixels, icc) = match rgb_space {
        Some(space) => (draw(&image, &space)?, CGColorSpace::icc_data(Some(&space)).map(|d| d.to_vec())),
        None => {
            // SAFETY: `kCGColorSpaceSRGB` is an immutable CFString constant exported by CoreGraphics.
            let srgb = CGColorSpace::with_name(Some(unsafe { kCGColorSpaceSRGB })).ok_or_else(|| decode_error("no sRGB color space"))?;
            (draw(&image, &srgb)?, None)
        }
    };
    let mut upright = pixels;
    upright.apply_orientation(source.orientation);
    Ok(HeifImage { image: upright, icc })
}

fn has_alpha(image: &CGImage) -> bool {
    !matches!(CGImage::alpha_info(Some(image)), CGImageAlphaInfo::None | CGImageAlphaInfo::NoneSkipLast | CGImageAlphaInfo::NoneSkipFirst)
}

fn draw(image: &CGImage, space: &CGColorSpace) -> Result<DynamicImage, ProcessError> {
    let (width, height) = (CGImage::width(Some(image)), CGImage::height(Some(image)));
    let alpha = has_alpha(image);
    let stride = width.checked_mul(BYTES_PER_PIXEL).ok_or_else(|| decode_error("image too wide"))?;
    let mut buffer = vec![0u8; stride.checked_mul(height).ok_or_else(|| decode_error("image too large"))?];
    let alpha_info = if alpha { CGImageAlphaInfo::PremultipliedLast } else { CGImageAlphaInfo::NoneSkipLast };
    {
        // SAFETY: `buffer` holds `height` rows of `stride` bytes (8-bit RGBX or premultiplied RGBA) and outlives `context`, which is dropped at the end of this block before `buffer` is read.
        let context = unsafe {
            CGBitmapContextCreate(buffer.as_mut_ptr().cast(), width, height, 8, stride, Some(space), alpha_info.0 | CGImageByteOrderInfo::Order32Big.0)
        }
        .ok_or_else(|| decode_error("CoreGraphics can't create a bitmap"))?;
        let rect = CGRect::new(CGPoint::new(0.0, 0.0), CGSize::new(width as f64, height as f64));
        CGContext::draw_image(Some(&context), rect, Some(image));
    }
    let (Ok(w), Ok(h)) = (u32::try_from(width), u32::try_from(height)) else {
        return Err(decode_error("image too large"));
    };
    let short = || decode_error("short pixel buffer");
    if alpha {
        buffer.as_chunks_mut::<BYTES_PER_PIXEL>().0.iter_mut().for_each(unpremultiply);
        return Ok(DynamicImage::ImageRgba8(RgbaImage::from_raw(w, h, buffer).ok_or_else(short)?));
    }
    let rgb: Vec<u8> = buffer.as_chunks::<BYTES_PER_PIXEL>().0.iter().flat_map(|px| [px[0], px[1], px[2]]).collect();
    Ok(DynamicImage::ImageRgb8(RgbImage::from_raw(w, h, rgb).ok_or_else(short)?))
}

fn unpremultiply(px: &mut [u8; BYTES_PER_PIXEL]) {
    let a = u16::from(px[3]);
    if a == 0 || a == 255 {
        return;
    }
    for c in &mut px[..3] {
        *c = u8::try_from((u16::from(*c) * 255 + a / 2) / a).unwrap_or(u8::MAX);
    }
}
