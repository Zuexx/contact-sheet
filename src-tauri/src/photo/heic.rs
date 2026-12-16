use super::process::ProcessError;
use image::DynamicImage;

#[cfg(target_os = "macos")]
#[path = "heic/imageio.rs"]
mod platform;

#[cfg(windows)]
#[path = "heic/libheif.rs"]
mod platform;

#[cfg(not(any(target_os = "macos", windows)))]
#[path = "heic/unsupported.rs"]
mod platform;

pub use platform::{decode, dimensions};

const BRANDS: [&[u8; 4]; 6] = [b"heic", b"heix", b"heim", b"heis", b"mif1", b"msf1"];
const AV1_BRANDS: [&[u8; 4]; 2] = [b"avif", b"avis"];

pub struct HeifImage {
    pub image: DynamicImage,
    pub icc: Option<Vec<u8>>,
}

pub fn is_heif(head: &[u8]) -> bool {
    let Some(size) = head.get(0..4).map(|b| u32::from_be_bytes([b[0], b[1], b[2], b[3]]) as usize) else {
        return false;
    };
    if head.get(4..8) != Some(b"ftyp") || size < 16 {
        return false;
    }
    let ftyp = &head[..size.min(head.len())];
    let major = ftyp.get(8..12);
    let compatible = ftyp.get(16..).unwrap_or_default().as_chunks::<4>().0.iter().map(|b| b.as_slice());
    let brands: Vec<&[u8]> = major.into_iter().chain(compatible).collect();
    let any_of = |set: &[&[u8; 4]]| brands.iter().any(|brand| set.iter().any(|b| b.as_slice() == *brand));
    any_of(&BRANDS) && !any_of(&AV1_BRANDS)
}

fn decode_error(e: impl std::fmt::Display) -> ProcessError {
    ProcessError::Decode(e.to_string())
}
