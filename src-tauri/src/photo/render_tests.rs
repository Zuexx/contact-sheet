use std::io::Cursor;

use serde_json::{Value, json};

use super::render::{Render, RenderError, RenderTool, from_png, positive_prompt};
use super::test_images::{TextKind, png_rgba, png_with_text};

fn prompt(graph: &Value) -> Result<String, RenderError> {
    positive_prompt(&graph.to_string())
}

fn sd(text: Value) -> Value {
    json!({
        "4": { "class_type": "CheckpointLoaderSimple", "inputs": { "ckpt_name": "secret-model.safetensors" } },
        "6": { "class_type": "CLIPTextEncode", "inputs": { "text": text, "clip": ["4", 1] } },
        "7": { "class_type": "CLIPTextEncode", "inputs": { "text": "NEGATIVE-WORDS", "clip": ["4", 1] } },
        "3": { "class_type": "KSampler", "inputs": {
            "seed": 918273645, "steps": 20, "cfg": 7.0, "model": ["4", 0], "positive": ["6", 0], "negative": ["7", 0]
        } }
    })
}

fn unknown(class_type: &str) -> RenderError {
    RenderError::Unknown { class_type: class_type.to_string() }
}

#[test]
fn stable_diffusion_reads_the_positive_text() {
    assert_eq!(prompt(&sd(json!("a lighthouse in fog"))), Ok("a lighthouse in fog".to_string()));
}

#[test]
fn ksampler_advanced_and_sampler_custom_read_positive() {
    for sampler in ["KSamplerAdvanced", "SamplerCustom"] {
        let mut graph = sd(json!("tower"));
        graph["3"]["class_type"] = json!(sampler);
        assert_eq!(prompt(&graph), Ok("tower".to_string()), "{sampler}");
    }
}

#[test]
fn flux_text_encoder_reads_t5xxl() {
    let graph = json!({
        "6": { "class_type": "CLIPTextEncodeFlux", "inputs": { "clip_l": "short tags", "t5xxl": "a long flux sentence", "guidance": 3.5 } },
        "3": { "class_type": "KSampler", "inputs": { "positive": ["6", 0], "negative": ["6", 0] } }
    });
    assert_eq!(prompt(&graph), Ok("a long flux sentence".to_string()));
}

#[test]
fn flux_guider_chain_is_followed() {
    let graph = json!({
        "6": { "class_type": "CLIPTextEncode", "inputs": { "text": "neon street at night", "clip": ["11", 0] } },
        "26": { "class_type": "FluxGuidance", "inputs": { "conditioning": ["6", 0], "guidance": 3.5 } },
        "22": { "class_type": "BasicGuider", "inputs": { "model": ["12", 0], "conditioning": ["26", 0] } },
        "13": { "class_type": "SamplerCustomAdvanced", "inputs": { "noise": ["25", 0], "guider": ["22", 0], "sampler": ["16", 0] } }
    });
    assert_eq!(prompt(&graph), Ok("neon street at night".to_string()));
}

#[test]
fn cfg_guider_reads_positive() {
    let graph = json!({
        "6": { "class_type": "CLIPTextEncode", "inputs": { "text": "yes" } },
        "7": { "class_type": "CLIPTextEncode", "inputs": { "text": "no" } },
        "22": { "class_type": "CFGGuider", "inputs": { "positive": ["6", 0], "negative": ["7", 0], "cfg": 4 } },
        "13": { "class_type": "SamplerCustomAdvanced", "inputs": { "guider": ["22", 0] } }
    });
    assert_eq!(prompt(&graph), Ok("yes".to_string()));
}

#[test]
fn string_nodes_feed_the_text() {
    let graph = sd(json!(["30", 0]));
    let mut graph = graph;
    graph["30"] = json!({ "class_type": "StringConcatenate", "inputs": { "string_a": ["31", 0], "string_b": ["32", 0], "delimiter": ", " } });
    graph["31"] = json!({ "class_type": "PrimitiveString", "inputs": { "value": "cat" } });
    graph["32"] = json!({ "class_type": "PrimitiveStringMultiline", "inputs": { "value": "on a roof" } });
    assert_eq!(prompt(&graph), Ok("cat, on a roof".to_string()));

    graph["30"] = json!({ "class_type": "PrimitiveNode", "inputs": { "value": "from a primitive" } });
    assert_eq!(prompt(&graph), Ok("from a primitive".to_string()));
}

#[test]
fn the_sampler_with_the_smallest_numeric_id_wins() {
    let mut graph = sd(json!("first pass"));
    graph["9"] = graph["3"].clone();
    graph["10"] = graph["3"].clone();
    graph.as_object_mut().expect("object").remove("3");
    graph["20"] = json!({ "class_type": "CLIPTextEncode", "inputs": { "text": "hires pass" } });
    graph["10"]["inputs"]["positive"] = json!(["20", 0]);
    assert_eq!(prompt(&graph), Ok("first pass".to_string()));

    graph["sub:1"] = graph["10"].clone();
    assert_eq!(prompt(&graph), Ok("first pass".to_string()));
}

#[test]
fn conditioning_combine_joins_with_a_blank_line() {
    let mut graph = sd(json!("left"));
    graph["8"] = json!({ "class_type": "CLIPTextEncode", "inputs": { "text": "right" } });
    graph["9"] = json!({ "class_type": "ConditioningCombine", "inputs": { "conditioning_2": ["8", 0], "conditioning_1": ["6", 0] } });
    graph["3"]["inputs"]["positive"] = json!(["9", 0]);
    assert_eq!(prompt(&graph), Ok("left\n\nright".to_string()));

    graph["9"] = json!({ "class_type": "ConditioningConcat", "inputs": { "conditioning_from": ["8", 0], "conditioning_to": ["6", 0] } });
    assert_eq!(prompt(&graph), Ok("left\n\nright".to_string()));
}

#[test]
fn controlnet_and_area_nodes_pass_through() {
    for (class_type, input) in [
        ("ControlNetApplyAdvanced", "positive"),
        ("ControlNetApply", "conditioning"),
        ("ConditioningSetTimestepRange", "conditioning"),
        ("ConditioningSetArea", "conditioning"),
        ("ConditioningSetAreaPercentage", "conditioning"),
        ("ConditioningSetMask", "conditioning"),
    ] {
        let mut graph = sd(json!("through"));
        graph["12"] = json!({ "class_type": class_type, "inputs": { input: ["6", 0], "negative": ["7", 0] } });
        graph["3"]["inputs"]["positive"] = json!(["12", 0]);
        assert_eq!(prompt(&graph), Ok("through".to_string()), "{class_type}");
    }
}

#[test]
fn controlnet_advanced_second_output_is_not_the_positive() {
    let mut graph = sd(json!("pos"));
    graph["12"] = json!({ "class_type": "ControlNetApplyAdvanced", "inputs": { "positive": ["6", 0], "negative": ["7", 0] } });
    graph["3"]["inputs"]["positive"] = json!(["12", 1]);
    assert_eq!(prompt(&graph), Err(unknown("ControlNetApplyAdvanced")));
}

#[test]
fn an_unknown_node_is_named() {
    let mut graph = sd(json!("x"));
    graph["6"]["class_type"] = json!("easy positive");
    let err = prompt(&graph).expect_err("unknown");
    assert_eq!(err, unknown("easy positive"));
}

#[test]
fn an_unknown_string_node_is_named() {
    let mut graph = sd(json!(["40", 0]));
    graph["40"] = json!({ "class_type": "WildcardProcessor", "inputs": { "text": "x" } });
    assert_eq!(prompt(&graph), Err(unknown("WildcardProcessor")));
}

#[test]
fn refusals() {
    let no_sampler = json!({ "6": { "class_type": "CLIPTextEncode", "inputs": { "text": "x" } } });
    assert_eq!(prompt(&no_sampler), Err(RenderError::NoSampler));
    assert_eq!(prompt(&sd(json!("   \n\t "))), Err(RenderError::Empty));
    assert_eq!(positive_prompt("{not json"), Err(RenderError::NotJson));
    assert_eq!(positive_prompt("[1, 2]"), Err(RenderError::NotJson));

    let mut dangling = sd(json!("x"));
    dangling["3"]["inputs"]["positive"] = json!(["99", 0]);
    assert_eq!(prompt(&dangling), Err(RenderError::Broken));

    let mut no_input = sd(json!("x"));
    no_input["3"]["inputs"].as_object_mut().expect("inputs").remove("positive");
    assert_eq!(prompt(&no_input), Err(RenderError::Broken));
}

#[test]
fn a_loop_is_broken_not_endless() {
    let graph = json!({
        "1": { "class_type": "FluxGuidance", "inputs": { "conditioning": ["2", 0] } },
        "2": { "class_type": "FluxGuidance", "inputs": { "conditioning": ["1", 0] } },
        "3": { "class_type": "KSampler", "inputs": { "positive": ["1", 0] } }
    });
    assert_eq!(prompt(&graph), Err(RenderError::Broken));
}

#[test]
fn a_huge_fan_out_is_cut_off() {
    let mut graph = json!({
        "0": { "class_type": "CLIPTextEncode", "inputs": { "text": "leaf" } },
        "999": { "class_type": "KSampler", "inputs": { "positive": ["60", 0] } }
    });
    for i in 1..=60 {
        let below = (i - 1).to_string();
        graph[i.to_string()] = json!({ "class_type": "ConditioningCombine", "inputs": { "conditioning_1": [below, 0], "conditioning_2": [below, 0] } });
    }
    assert_eq!(prompt(&graph), Err(RenderError::Broken));
}

#[test]
fn a_very_long_chain_does_not_overflow_the_stack() {
    let mut graph = json!({
        "0": { "class_type": "CLIPTextEncode", "inputs": { "text": "deep" } },
        "a": { "class_type": "KSampler", "inputs": { "positive": ["100000", 0] } }
    });
    for i in 1..=100_000 {
        graph[i.to_string()] = json!({ "class_type": "FluxGuidance", "inputs": { "conditioning": [(i - 1).to_string(), 0] } });
    }
    assert_eq!(prompt(&graph), Err(RenderError::Broken));
}

#[test]
fn escaped_unicode_and_whitespace() {
    let raw = r#"{"6":{"class_type":"CLIPTextEncode","inputs":{"text":"  中文的燈塔\n\nsecond line  \n"}},"3":{"class_type":"KSampler","inputs":{"positive":["6",0]}}}"#;
    assert_eq!(positive_prompt(raw), Ok("中文的燈塔\n\nsecond line".to_string()));
}

fn comfy() -> Render {
    Render { tool: RenderTool::ComfyUI, prompt: "a lighthouse in fog".to_string() }
}

#[test]
fn every_text_chunk_kind_is_read() {
    let graph = sd(json!("a lighthouse in fog")).to_string();
    for kind in [TextKind::Text, TextKind::Ztxt, TextKind::Itxt, TextKind::TextAfterImage] {
        let png = png_with_text("prompt", &graph, kind);
        assert_eq!(from_png(Cursor::new(png)), Ok(Some(comfy())));
    }
}

#[test]
fn only_the_prompt_keyword_counts() {
    let graph = sd(json!("a lighthouse in fog")).to_string();
    assert_eq!(from_png(Cursor::new(png_with_text("workflow", &graph, TextKind::Text))), Ok(None));
    assert_eq!(from_png(Cursor::new(png_with_text("parameters", "a cat, Steps: 20", TextKind::Text))), Ok(None));
}

#[test]
fn plain_pngs_and_other_formats_are_not_renders() {
    let png = png_rgba(&image::RgbaImage::new(4, 4), None);
    assert_eq!(from_png(Cursor::new(png)), Ok(None));
    assert_eq!(from_png(Cursor::new(b"\xFF\xD8\xFF\xE0 not a png".to_vec())), Ok(None));
}

#[test]
fn a_prompt_block_without_a_prompt_is_an_error() {
    let png = png_with_text("prompt", "{oops", TextKind::Text);
    assert_eq!(from_png(Cursor::new(png)), Err(RenderError::NotJson));
}

#[test]
fn error_messages_name_the_cause() {
    let text = unknown("easy positive").to_string();
    assert!(text.contains("easy positive"), "{text}");
    for err in [RenderError::NotJson, RenderError::NoSampler, RenderError::Empty, RenderError::Broken] {
        assert!(!err.to_string().is_empty());
    }
}
