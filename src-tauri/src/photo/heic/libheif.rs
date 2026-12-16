use super::{HeifImage, decode_error};
use crate::photo::process::ProcessError;
use image::RgbImage;
use libheif_rs::{ColorSpace, HeifContext, LibHeif, RgbChroma};

const CHANNELS: usize = 3;

pub fn dimensions(bytes: &[u8]) -> Result<(u32, u32), ProcessError> {
    let context = HeifContext::read_from_bytes(bytes).map_err(decode_error)?;
    let handle = context.primary_image_handle().map_err(decode_error)?;
    Ok((handle.width(), handle.height()))
}

pub fn decode(bytes: &[u8]) -> Result<HeifImage, ProcessError> {
    let library = LibHeif::new();
    let context = HeifContext::read_from_bytes(bytes).map_err(decode_error)?;
    let handle = context.primary_image_handle().map_err(decode_error)?;
    let decoded = library.decode(&handle, ColorSpace::Rgb(RgbChroma::Rgb), None).map_err(decode_error)?;
    let plane = decoded.planes().interleaved.ok_or_else(|| decode_error("no interleaved plane"))?;
    if usize::from(plane.storage_bits_per_pixel) != CHANNELS * 8 {
        return Err(decode_error(format!("{} bits per pixel", plane.storage_bits_per_pixel)));
    }
    let row = plane.width as usize * CHANNELS;
    let pixels: Vec<u8> = plane.data.chunks(plane.stride).take(plane.height as usize).flat_map(|r| &r[..row]).copied().collect();
    let image = RgbImage::from_raw(plane.width, plane.height, pixels).ok_or_else(|| decode_error("short pixel buffer"))?;
    let icc = handle.color_profile_raw().map(|p| p.data);
    Ok(HeifImage { image, icc })
}
