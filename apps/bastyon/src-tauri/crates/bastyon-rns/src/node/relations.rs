//! Core fields from LXMF 1.1.1. The older Bastyon envelope remains intact,
//! including any signed return address in the same message.
use super::{Custom, Value};
use crate::types::LxmfFields;
use lxmf_core::constants::{
    COMMENT_FOR, CONTINUATION_OF, FIELD_COMMENT, FIELD_CONTINUATION, FIELD_REACTION,
    FIELD_RENDERER, FIELD_REPLY_QUOTE, FIELD_REPLY_TO, REACTION_CONTENT, REACTION_TO,
    RENDERER_BBCODE,
};

type Fields = [(Value, Value)];

fn get(fields: &Fields, id: u8) -> Option<&Value> {
    fields
        .iter()
        .find(|(k, _)| k.as_uint() == Some(id.into()))
        .map(|(_, v)| v)
}

fn nested(fields: &Fields, id: u8) -> Option<&Fields> {
    match get(fields, id)? {
        Value::Map(entries) => Some(entries),
        _ => None,
    }
}

fn target(fields: &Fields, id: u8) -> Option<String> {
    let bytes = get(fields, id)?.as_bin()?;
    (bytes.len() == 32).then(|| hex::encode(bytes))
}

fn utf8(fields: &Fields, id: u8, max: usize) -> Option<String> {
    let bytes = get(fields, id)?.as_bin()?;
    if bytes.len() > max {
        return None;
    }
    let text = std::str::from_utf8(bytes).ok()?;
    (!text.trim().is_empty()).then(|| text.to_owned())
}

pub(super) fn read(fields: &Fields) -> Option<LxmfFields> {
    let mut result = LxmfFields::default();
    result.locations = super::telemetry::read(fields);
    if let Some(map) = nested(fields, FIELD_REACTION) {
        if let (Some(hash), Some(content)) =
            (target(map, REACTION_TO), utf8(map, REACTION_CONTENT, 256))
        {
            result.reaction_to = Some(hash);
            result.reaction = Some(content);
        }
    }
    result.reply_to = target(fields, FIELD_REPLY_TO);
    result.quote = utf8(fields, FIELD_REPLY_QUOTE, 4096);
    result.comment_for = nested(fields, FIELD_COMMENT).and_then(|f| target(f, COMMENT_FOR));
    result.continuation_of =
        nested(fields, FIELD_CONTINUATION).and_then(|f| target(f, CONTINUATION_OF));
    result.renderer = get(fields, FIELD_RENDERER)
        .and_then(Value::as_uint)
        .filter(|id| *id <= u64::from(RENDERER_BBCODE))
        .map(|v| v as u8);
    (result != LxmfFields::default()).then_some(result)
}

fn pair(id: u8, v: Value) -> (Value, Value) {
    (Value::UInt(id.into()), v)
}

// Only interpret our own outgoing envelope. Do not promote an arbitrary
// incoming CUSTOM_DATA payload to verified LXMF metadata.
pub(super) fn append(fields: &mut Vec<(Value, Value)>, custom: &Custom, content: &str) {
    if !matches!(
        custom.kind.as_str(),
        "bastyon.binding/1" | "bastyon.relation/1"
    ) {
        return;
    }
    let Ok(data) = serde_json::from_str::<serde_json::Value>(&custom.data) else {
        return;
    };
    let relation = &data["relation"];
    let Some(hash) = relation["target"]
        .as_str()
        .filter(|s| s.len() == 64)
        .and_then(|s| hex::decode(s).ok())
    else {
        return;
    };
    match relation["kind"].as_str() {
        Some("reply") => {
            fields.push(pair(FIELD_REPLY_TO, Value::Bin(hash)));
            if let Some(quote) = relation["quote"]
                .as_str()
                .filter(|s| !s.is_empty() && s.len() <= 99)
            {
                fields.push(pair(
                    FIELD_REPLY_QUOTE,
                    Value::Bin(quote.as_bytes().to_vec()),
                ));
            }
        }
        Some("reaction") if !content.trim().is_empty() && content.len() <= 256 => {
            fields.push(pair(
                FIELD_REACTION,
                Value::Map(vec![
                    pair(REACTION_TO, Value::Bin(hash)),
                    pair(REACTION_CONTENT, Value::Bin(content.as_bytes().to_vec())),
                ]),
            ));
        }
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::super::attachments_of;
    use super::*;
    use lxmf_core::constants::{AM_OPUS_OGG, FIELD_AUDIO, FIELD_IMAGE};

    #[test]
    fn comments_continuations_and_renderer_hints() {
        for id in 0..=3 {
            let fields = vec![
                pair(
                    FIELD_COMMENT,
                    Value::Map(vec![pair(COMMENT_FOR, Value::Bin(vec![0xab; 32]))]),
                ),
                pair(
                    FIELD_CONTINUATION,
                    Value::Map(vec![pair(CONTINUATION_OF, Value::Bin(vec![0xcd; 32]))]),
                ),
                pair(FIELD_RENDERER, Value::UInt(id)),
            ];
            let decoded = read(&fields).unwrap();
            assert_eq!(decoded.comment_for.unwrap(), "ab".repeat(32));
            assert_eq!(decoded.continuation_of.unwrap(), "cd".repeat(32));
            assert_eq!(decoded.renderer, Some(id as u8));
        }
    }

    #[test]
    fn malformed_or_experimental_fields_do_not_create_relations_or_images() {
        let fields = vec![
            pair(FIELD_REPLY_TO, Value::Bin(vec![0; 16])),
            pair(FIELD_REPLY_QUOTE, Value::Bin(vec![0xff])),
            pair(
                FIELD_REACTION,
                Value::Map(vec![
                    pair(REACTION_TO, Value::Bin(vec![0; 32])),
                    pair(REACTION_CONTENT, Value::Bin(vec![65; 257])),
                ]),
            ),
            pair(FIELD_RENDERER, Value::UInt(255)),
            (
                Value::UInt(256 + u64::from(FIELD_IMAGE)),
                Value::Array(vec![Value::Str("jpg".into()), Value::Bin(vec![1])]),
            ),
        ];
        assert!(read(&fields).is_none());
        assert!(attachments_of(&fields).0.is_empty());
    }

    #[test]
    fn meshchat_chromium_media_recorder_container() {
        let clip = include_bytes!("../../../../../src/mesh/testdata/voice-chrome.webm");
        let fields = vec![pair(
            FIELD_AUDIO,
            Value::Array(vec![
                Value::UInt(AM_OPUS_OGG.into()),
                Value::Bin(clip.to_vec()),
            ]),
        )];
        let (audio, marks) = attachments_of(&fields);
        assert!(marks.is_empty());
        assert_eq!(audio[0].mime, "audio/webm");
        assert_eq!(audio[0].data, super::super::b64(clip));
    }

    #[test]
    fn binding_carries_standard_reply_once() {
        let custom=Custom{kind:"bastyon.binding/1".into(),data:serde_json::json!({"v":1,"relation":{"kind":"reply","target":"ab".repeat(32),"quote":"Кириллица"}}).to_string()};
        let mut fields = Vec::new();
        append(&mut fields, &custom, "OK");
        assert_eq!(fields.len(), 2);
        let decoded = read(&fields).unwrap();
        assert_eq!(decoded.reply_to.unwrap(), "ab".repeat(32));
        assert_eq!(decoded.quote.unwrap(), "Кириллица");
    }
}
