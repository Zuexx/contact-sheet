use super::HeifImage;
use crate::photo::process::ProcessError;

pub fn dimensions(_bytes: &[u8]) -> Result<(u32, u32), ProcessError> {
    Err(ProcessError::Unsupported)
}

pub fn decode(_bytes: &[u8]) -> Result<HeifImage, ProcessError> {
    Err(ProcessError::Unsupported)
}
