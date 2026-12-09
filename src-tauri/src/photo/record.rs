use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, specta::Type, Clone, Debug, PartialEq)]
pub struct PhotoRecord {
    pub id: String,
    pub file: String,
    pub taken: String,
    pub width: u32,
    pub height: u32,
    pub sizes: Vec<u32>,
    pub placeholder: String,
    pub color: String,
    pub make: String,
    pub model: String,
    pub lens: Option<String>,
    pub focal: Option<f64>,
    pub focal35: Option<u32>,
    pub aperture: Option<f64>,
    pub shutter: Option<String>,
    pub iso: Option<u32>,
    pub ev: Option<f64>,
    pub title: String,
    pub caption: String,
}
