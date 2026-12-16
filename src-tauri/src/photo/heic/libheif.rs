use super::{HeifImage, decode_error};
use crate::photo::process::ProcessError;
use image::{DynamicImage, RgbImage, RgbaImage};
use libheif_rs::{ColorSpace, HeifContext, LibHeif, RgbChroma};


pub fn dimensions(bytes: &[u8]) -> Result<(u32, u32), ProcessError> {
    let context = HeifContext::read_from_bytes(bytes).map_err(decode_error)?;
    let handle = context.primary_image_handle().map_err(decode_error)?;
    Ok((handle.width(), handle.height()))
}

pub fn decode(bytes: &[u8]) -> Result<HeifImage, ProcessError> {
    let library = LibHeif::new();
    let context = HeifContext::read_from_bytes(bytes).map_err(decode_error)?;
    let handle = context.primary_image_handle().map_err(decode_error)?;
    let (chroma, channels) = if handle.has_alpha_channel() { (RgbChroma::Rgba, 4) } else { (RgbChroma::Rgb, 3) };
    let decoded = library.decode(&handle, ColorSpace::Rgb(chroma), None).map_err(decode_error)?;
    let plane = decoded.planes().interleaved.ok_or_else(|| decode_error("no interleaved plane"))?;
    if usize::from(plane.storage_bits_per_pixel) != channels * 8 {
        return Err(decode_error(format!("{} bits per pixel", plane.storage_bits_per_pixel)));
    }
    let row = plane.width as usize * channels;
    let pixels: Vec<u8> = plane.data.chunks(plane.stride).take(plane.height as usize).flat_map(|r| &r[..row]).copied().collect();
    let short = || decode_error("short pixel buffer");
    let image = match chroma {
        RgbChroma::Rgba => DynamicImage::ImageRgba8(RgbaImage::from_raw(plane.width, plane.height, pixels).ok_or_else(short)?),
        _ => DynamicImage::ImageRgb8(RgbImage::from_raw(plane.width, plane.height, pixels).ok_or_else(short)?),
    };
    let icc = handle.color_profile_raw().map(|p| p.data);
    Ok(HeifImage { image, icc })
}
