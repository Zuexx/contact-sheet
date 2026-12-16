use std::fmt;
use std::io::{Read, Seek, SeekFrom};

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

const PNG_SIGNATURE: &[u8; 8] = b"\x89PNG\r\n\x1a\n";
const PROMPT_PREFIX: &[u8] = b"prompt\0";
const IEND: &[u8; 4] = b"IEND";
const CRC_LEN: u64 = 4;
pub const MAX_PROMPT_BLOCK: usize = 16 << 20;
pub const MAX_PROMPT_LEN: usize = 64 << 10;
const MAX_DEPTH: usize = 64;
const MAX_STEPS: usize = 10_000;
const PART_SEPARATOR: &str = "\n\n";

const SAMPLERS: [(&str, &str); 4] =
    [("KSampler", "positive"), ("KSamplerAdvanced", "positive"), ("SamplerCustom", "positive"), ("SamplerCustomAdvanced", "guider")];

const TEXT_ENCODERS: [(&str, &str); 3] =
    [("CLIPTextEncode", "text"), ("CLIPTextEncodeFlux", "t5xxl"), ("TextEncodeQwenImage21", "prompt")];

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
    TooLarge,
    TooLong,
}

impl fmt::Display for RenderError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let text = match self {
            Self::NotJson => tr!("prompt 區塊不是 ComfyUI 的 JSON", "the prompt block isn't ComfyUI JSON").to_string(),
            Self::NoSampler => tr!("找不到取樣節點", "no sampler node").to_string(),
            Self::Unknown { class_type } => trf!("不認得的節點 `{class_type}`", "unknown node `{class_type}`"),
            Self::Empty => tr!("prompt 是空的", "the prompt is empty").to_string(),
            Self::Broken => tr!("節點的連線壞掉了", "the node links are broken").to_string(),
            Self::TooLarge => tr!("prompt 區塊超過 16 MiB", "the prompt block is over 16 MiB").to_string(),
            Self::TooLong => tr!("組出來的 prompt 超過 64 KiB", "the assembled prompt is over 64 KiB").to_string(),
        };
        f.write_str(&text)
    }
}

pub fn from_png<R: Read + Seek>(mut source: R) -> Result<Option<Render>, RenderError> {
    let mut signature = [0u8; 8];
    if source.read_exact(&mut signature).is_err() || &signature != PNG_SIGNATURE {
        return Ok(None);
    }
    let Some(text) = prompt_block(&mut source)? else {
        return Ok(None);
    };
    let prompt = positive_prompt(&text)?;
    Ok(Some(Render { tool: RenderTool::ComfyUI, prompt }))
}

fn prompt_block<R: Read + Seek>(source: &mut R) -> Result<Option<String>, RenderError> {
    loop {
        let mut head = [0u8; 8];
        if source.read_exact(&mut head).is_err() {
            return Ok(None);
        }
        let length = u64::from(u32::from_be_bytes([head[0], head[1], head[2], head[3]]));
        let kind = [head[4], head[5], head[6], head[7]];
        if &kind == IEND {
            return Ok(None);
        }
        let mut skip = length;
        if let Some(text_kind) = TextBlock::of(&kind) {
            let mut start = Vec::new();
            let _ = source.by_ref().take(length.min(PROMPT_PREFIX.len() as u64)).read_to_end(&mut start);
            if start == PROMPT_PREFIX {
                if length > MAX_PROMPT_BLOCK as u64 {
                    return Err(RenderError::TooLarge);
                }
                let mut data = Vec::new();
                let _ = source.by_ref().take(length - start.len() as u64).read_to_end(&mut data);
                return text_kind.decode(&data).map(Some);
            }
            skip -= start.len() as u64;
        }
        let Ok(offset) = i64::try_from(skip + CRC_LEN) else {
            return Ok(None);
        };
        if source.seek(SeekFrom::Current(offset)).is_err() {
            return Ok(None);
        }
    }
}

#[derive(Clone, Copy)]
enum TextBlock {
    Text,
    Ztxt,
    Itxt,
}

impl TextBlock {
    fn of(kind: &[u8; 4]) -> Option<Self> {
        match kind {
            b"tEXt" => Some(Self::Text),
            b"zTXt" => Some(Self::Ztxt),
            b"iTXt" => Some(Self::Itxt),
            _ => None,
        }
    }

    fn decode(self, data: &[u8]) -> Result<String, RenderError> {
        match self {
            Self::Text => Ok(latin1(data)),
            Self::Ztxt => match data {
                [0, packed @ ..] => inflate(packed).map(|raw| latin1(&raw)),
                _ => Err(RenderError::NotJson),
            },
            Self::Itxt => {
                let [compressed, method, rest @ ..] = data else {
                    return Err(RenderError::NotJson);
                };
                let mut fields = rest.splitn(3, |b| *b == 0);
                let (Some(_language), Some(_translated), Some(text)) = (fields.next(), fields.next(), fields.next()) else {
                    return Err(RenderError::NotJson);
                };
                let raw = match (compressed, method) {
                    (0, _) => text.to_vec(),
                    (1, 0) => inflate(text)?,
                    _ => return Err(RenderError::NotJson),
                };
                String::from_utf8(raw).map_err(|_| RenderError::NotJson)
            }
        }
    }
}

fn inflate(packed: &[u8]) -> Result<Vec<u8>, RenderError> {
    fdeflate::decompress_to_vec_bounded(packed, MAX_PROMPT_BLOCK).map_err(|e| match e {
        fdeflate::BoundedDecompressionError::OutputTooLarge { .. } => RenderError::TooLarge,
        fdeflate::BoundedDecompressionError::DecompressionError { .. } => RenderError::NotJson,
    })
}

fn latin1(bytes: &[u8]) -> String {
    bytes.iter().map(|&b| char::from(b)).collect()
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

fn within_limit(text: String) -> Result<String, RenderError> {
    if text.len() > MAX_PROMPT_LEN {
        return Err(RenderError::TooLong);
    }
    Ok(text)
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
            Value::String(text) if want == Want::Text => {
                if text.len() > MAX_PROMPT_LEN {
                    return Err(RenderError::TooLong);
                }
                Ok(text.clone())
            }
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
                within_limit(parts.join(PART_SEPARATOR))
            }
            Want::Text if STRING_VALUES.contains(&class) => self.input(node, "value", Want::Text),
            Want::Text if class == STRING_CONCATENATE => {
                let a = self.input(node, "string_a", Want::Text)?;
                let b = self.input(node, "string_b", Want::Text)?;
                let delimiter = match node.get("inputs").and_then(|inputs| inputs.get("delimiter")) {
                    Some(value) => self.value(value, Want::Text)?,
                    None => String::new(),
                };
                within_limit(format!("{a}{delimiter}{b}"))
            }
            Want::Text => Err(unknown()),
        }
    }
}
