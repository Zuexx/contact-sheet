use std::fmt;
use std::io::{BufRead, Seek, SeekFrom};

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

const PNG_SIGNATURE: &[u8; 8] = b"\x89PNG\r\n\x1a\n";
const PROMPT_KEYWORD: &str = "prompt";
const MAX_DEPTH: usize = 64;
const MAX_STEPS: usize = 10_000;
const PART_SEPARATOR: &str = "\n\n";

const SAMPLERS: [(&str, &str); 4] =
    [("KSampler", "positive"), ("KSamplerAdvanced", "positive"), ("SamplerCustom", "positive"), ("SamplerCustomAdvanced", "guider")];

const TEXT_ENCODERS: [(&str, &str); 2] = [("CLIPTextEncode", "text"), ("CLIPTextEncodeFlux", "t5xxl")];

const PASS_THROUGH: [(&str, &str); 9] = [
    ("FluxGuidance", "conditioning"),
    ("ConditioningSetTimestepRange", "conditioning"),
    ("ConditioningSetArea", "conditioning"),
    ("ConditioningSetAreaPercentage", "conditioning"),
    ("ConditioningSetMask", "conditioning"),
    ("ControlNetApply", "conditioning"),
    ("ControlNetApplyAdvanced", "positive"),
    ("CFGGuider", "positive"),
    ("BasicGuider", "conditioning"),
];

const COMBINERS: [(&str, [&str; 2]); 2] =
    [("ConditioningCombine", ["conditioning_1", "conditioning_2"]), ("ConditioningConcat", ["conditioning_to", "conditioning_from"])];

const STRING_VALUES: [&str; 3] = ["PrimitiveString", "PrimitiveStringMultiline", "PrimitiveNode"];
const STRING_CONCATENATE: &str = "StringConcatenate";

#[derive(Serialize, Deserialize, specta::Type, Clone, Debug, PartialEq)]
pub struct Render {
    pub tool: RenderTool,
    pub prompt: String,
}

#[derive(Serialize, Deserialize, specta::Type, Clone, Copy, Debug, PartialEq)]
pub enum RenderTool {
    ComfyUI,
}

#[derive(Debug, Clone, PartialEq)]
pub enum RenderError {
    NotJson,
    NoSampler,
    Unknown { class_type: String },
    Empty,
    Broken,
}

impl fmt::Display for RenderError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let text = match self {
            Self::NotJson => tr!("prompt 區塊不是 ComfyUI 的 JSON", "the prompt block isn't ComfyUI JSON").to_string(),
            Self::NoSampler => tr!("找不到取樣節點", "no sampler node").to_string(),
            Self::Unknown { class_type } => trf!("不認得的節點 `{class_type}`", "unknown node `{class_type}`"),
            Self::Empty => tr!("prompt 是空的", "the prompt is empty").to_string(),
            Self::Broken => tr!("節點的連線壞掉了", "the node links are broken").to_string(),
        };
        f.write_str(&text)
    }
}

pub fn from_png<R: BufRead + Seek>(mut source: R) -> Result<Option<Render>, RenderError> {
    let mut signature = [0u8; 8];
    let is_png = source.read_exact(&mut signature).is_ok() && &signature == PNG_SIGNATURE;
    if !is_png || source.seek(SeekFrom::Start(0)).is_err() {
        return Ok(None);
    }
    let Ok(mut reader) = png::Decoder::new(source).read_info() else {
        return Ok(None);
    };
    let _ = reader.finish();
    let info = reader.info();
    let text = info
        .uncompressed_latin1_text
        .iter()
        .find(|c| c.keyword == PROMPT_KEYWORD)
        .map(|c| Ok(c.text.clone()))
        .or_else(|| info.compressed_latin1_text.iter().find(|c| c.keyword == PROMPT_KEYWORD).map(|c| c.get_text()))
        .or_else(|| info.utf8_text.iter().find(|c| c.keyword == PROMPT_KEYWORD).map(|c| c.get_text()));
    let Some(text) = text else {
        return Ok(None);
    };
    let prompt = positive_prompt(&text.map_err(|_| RenderError::NotJson)?)?;
    Ok(Some(Render { tool: RenderTool::ComfyUI, prompt }))
}

pub fn positive_prompt(prompt_json: &str) -> Result<String, RenderError> {
    let graph: Value = serde_json::from_str(prompt_json).map_err(|_| RenderError::NotJson)?;
    let nodes = graph.as_object().ok_or(RenderError::NotJson)?;
    let (sampler, input) = first_sampler(nodes).ok_or(RenderError::NoSampler)?;
    let prompt = Walk { nodes, steps: 0, path: Vec::new() }.input(sampler, input, Want::Conditioning)?;
    let prompt = prompt.trim();
    if prompt.is_empty() {
        return Err(RenderError::Empty);
    }
    Ok(prompt.to_string())
}

fn class_of(node: &Value) -> Option<&str> {
    node.get("class_type")?.as_str()
}

fn first_sampler(nodes: &Map<String, Value>) -> Option<(&Value, &'static str)> {
    nodes
        .iter()
        .filter_map(|(id, node)| {
            let class = class_of(node)?;
            let (_, input) = SAMPLERS.iter().find(|(name, _)| *name == class)?;
            Some((id, node, *input))
        })
        .min_by_key(|(id, _, _)| match id.parse::<u64>() {
            Ok(n) => (0, n, String::new()),
            Err(_) => (1, 0, id.to_string()),
        })
        .map(|(_, node, input)| (node, input))
}

#[derive(Clone, Copy, PartialEq)]
enum Want {
    Conditioning,
    Text,
}

struct Walk<'a> {
    nodes: &'a Map<String, Value>,
    steps: usize,
    path: Vec<&'a str>,
}

impl<'a> Walk<'a> {
    fn input(&mut self, node: &'a Value, name: &str, want: Want) -> Result<String, RenderError> {
        let value = node.get("inputs").and_then(|inputs| inputs.get(name)).ok_or(RenderError::Broken)?;
        self.value(value, want)
    }

    fn value(&mut self, value: &'a Value, want: Want) -> Result<String, RenderError> {
        match value {
            Value::String(text) if want == Want::Text => Ok(text.clone()),
            Value::Array(link) => match link.as_slice() {
                [Value::String(id), output] => self.node(id, output.as_u64().ok_or(RenderError::Broken)?, want),
                _ => Err(RenderError::Broken),
            },
            _ => Err(RenderError::Broken),
        }
    }

    fn node(&mut self, id: &'a str, output: u64, want: Want) -> Result<String, RenderError> {
        self.steps += 1;
        if self.steps > MAX_STEPS || self.path.len() >= MAX_DEPTH || self.path.contains(&id) {
            return Err(RenderError::Broken);
        }
        let node = self.nodes.get(id).ok_or(RenderError::Broken)?;
        let class = class_of(node).ok_or(RenderError::Broken)?;
        if output != 0 {
            return Err(RenderError::Unknown { class_type: class.to_string() });
        }
        self.path.push(id);
        let found = self.by_class(node, class, want);
        self.path.pop();
        found
    }

    fn by_class(&mut self, node: &'a Value, class: &str, want: Want) -> Result<String, RenderError> {
        let unknown = || RenderError::Unknown { class_type: class.to_string() };
        let named = |table: &[(&str, &'static str)]| table.iter().find(|(name, _)| *name == class).map(|(_, input)| *input);
        match want {
            Want::Conditioning => {
                if let Some(input) = named(&TEXT_ENCODERS) {
                    return self.input(node, input, Want::Text);
                }
                if let Some(input) = named(&PASS_THROUGH) {
                    return self.input(node, input, Want::Conditioning);
                }
                let (_, inputs) = COMBINERS.iter().find(|(name, _)| *name == class).ok_or_else(unknown)?;
                let mut parts = Vec::new();
                for input in inputs {
                    let part = self.input(node, input, Want::Conditioning)?;
                    let part = part.trim();
                    if !part.is_empty() {
                        parts.push(part.to_string());
                    }
                }
                Ok(parts.join(PART_SEPARATOR))
            }
            Want::Text if STRING_VALUES.contains(&class) => self.input(node, "value", Want::Text),
            Want::Text if class == STRING_CONCATENATE => {
                let a = self.input(node, "string_a", Want::Text)?;
                let b = self.input(node, "string_b", Want::Text)?;
                let delimiter = match node.get("inputs").and_then(|inputs| inputs.get("delimiter")) {
                    Some(value) => self.value(value, Want::Text)?,
                    None => String::new(),
                };
                Ok(format!("{a}{delimiter}{b}"))
            }
            Want::Text => Err(unknown()),
        }
    }
}
