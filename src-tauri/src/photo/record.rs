use serde::{Deserialize, Serialize, Serializer};

use super::render::Render;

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
    #[serde(serialize_with = "like_javascript")]
    #[specta(type = Option<f64>)]
    pub focal: Option<f64>,
    pub focal35: Option<u32>,
    #[serde(serialize_with = "like_javascript")]
    #[specta(type = Option<f64>)]
    pub aperture: Option<f64>,
    pub shutter: Option<String>,
    pub iso: Option<u32>,
    #[serde(serialize_with = "like_javascript")]
    #[specta(type = Option<f64>)]
    pub ev: Option<f64>,
    pub title: String,
    pub caption: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub render: Option<Render>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub focus: Option<Focus>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub series: Option<String>,
}

#[derive(Serialize, Deserialize, specta::Type, Clone, Copy, Debug, PartialEq, Eq)]
pub struct Focus {
    pub x: u8,
    pub y: u8,
}

impl Focus {
    pub const MAX: u8 = 100;

    pub fn is_inside(self) -> bool {
        self.x <= Self::MAX && self.y <= Self::MAX
    }
}

const JS_SAFE_INTEGER: f64 = 9_007_199_254_740_991.0;

fn like_javascript<S: Serializer>(n: &Option<f64>, s: S) -> Result<S::Ok, S::Error> {
    match *n {
        Some(n) if n.fract() == 0.0 && n.abs() <= JS_SAFE_INTEGER => s.serialize_some(&(n as i64)),
        n => n.serialize(s),
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Origin {
    taken: String,
    file: String,
    make: String,
    model: String,
}

impl Origin {
    pub fn new(taken: &str, file: &str, make: &str, model: &str) -> Self {
        Self { taken: taken.to_string(), file: file.to_lowercase(), make: make.trim().to_string(), model: model.trim().to_string() }
    }
}

impl PhotoRecord {
    pub fn origin(&self) -> Origin {
        Origin::new(&self.taken, &self.file, &self.make, &self.model)
    }
}
