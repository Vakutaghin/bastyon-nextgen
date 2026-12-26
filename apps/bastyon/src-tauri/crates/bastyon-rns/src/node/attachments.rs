use super::*;

// LXMF uses raw whole Codec2 frames, without the LXST mode header.
// (LXMF mode, bitrate, bytes/frame, frames/second), up to two minutes.
const MODES: [(u64, u16, usize, usize); 7] = [
    (3, 700, 4, 25),
    (4, 1200, 6, 25),
    (5, 1300, 7, 25),
    (6, 1400, 7, 25),
    (7, 1600, 8, 25),
    (8, 2400, 6, 50),
    (9, 3200, 8, 50),
];

fn codec2_mode(mode: u64, size: usize) -> Option<u16> {
    MODES
        .iter()
        .find(|&&(id, _, bytes, fps)| {
            id == mode && size > 0 && size <= 120 * fps * bytes && size % bytes == 0
        })
        .map(|m| m.1)
}

pub(super) fn attachments_of(fields: &[(Value, Value)]) -> (Vec<Attachment>, String) {
    let mut out = Vec::new();
    let mut marks = String::new();
    for (key, value) in fields {
        let Some(items) = value.as_array() else {
            continue;
        };
        match key.as_uint().and_then(|k| u8::try_from(k).ok()) {
            Some(FIELD_IMAGE) => {
                let format = items.first().and_then(text_of).unwrap_or_default();
                let Some(bytes) = items.get(1).and_then(Value::as_bin) else {
                    continue;
                };
                out.push(match image_mime(&format) {
                    Some(mime) => Attachment {
                        kind: "image".into(),
                        name: format!("image.{}", mime.trim_start_matches("image/")),
                        mime: mime.into(),
                        data: b64(bytes),
                    },
                    None => Attachment {
                        kind: "file".into(),
                        name: file_name(&format!("image.{format}")),
                        mime: "application/octet-stream".into(),
                        data: b64(bytes),
                    },
                });
            }
            Some(FIELD_FILE_ATTACHMENTS) => {
                for file in items {
                    let Some(pair) = file.as_array() else {
                        continue;
                    };
                    if let (Some(name), Some(bytes)) = (
                        pair.first().and_then(text_of),
                        pair.get(1).and_then(Value::as_bin),
                    ) {
                        out.push(Attachment {
                            kind: "file".into(),
                            name: file_name(&name),
                            mime: "application/octet-stream".into(),
                            data: b64(bytes),
                        });
                    }
                }
            }
            Some(FIELD_AUDIO) => {
                let mode = items.first().and_then(Value::as_uint).unwrap_or(0);
                match items.get(1).and_then(Value::as_bin) {
                    Some(bytes)
                        if (AM_OPUS_OGG as u64..=AM_OPUS_LOSSLESS as u64).contains(&mode) =>
                    {
                        // MeshChat can put Chromium MediaRecorder WebM under mode 0x10.
                        let webm = bytes.starts_with(&[0x1a, 0x45, 0xdf, 0xa3]);
                        out.push(Attachment {
                            kind: "audio".into(),
                            name: if webm { "voice.webm" } else { "voice.ogg" }.into(),
                            mime: if webm { "audio/webm" } else { "audio/ogg" }.into(),
                            data: b64(bytes),
                        })
                    }
                    Some(bytes) => {
                        let Some(rate) = codec2_mode(mode, bytes.len()) else {
                            marks.push('🎤');
                            continue;
                        };
                        out.push(Attachment {
                            kind: "audio".into(),
                            name: format!("voice-{rate}.c2"),
                            mime: format!("audio/x-codec2;rate={rate}"),
                            data: b64(bytes),
                        });
                    }
                    _ => marks.push('🎤'),
                }
            }
            _ => {}
        }
    }
    (out, marks)
}

/// Поля LXMF для отправки: первая картинка — FIELD_IMAGE, голос Codec2 или Ogg Opus —
/// FIELD_AUDIO со своим номером режима,
/// остальное — файлами, как у Sideband и MeshChat.
pub(super) fn fields_of(attachments: &[Attachment]) -> Result<Vec<(Value, Value)>, String> {
    let mut image = None;
    let mut audio = None;
    let mut files = Vec::new();
    let mut total = 0usize;
    for a in attachments {
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(a.data.as_bytes())
            .map_err(|_| err("rns_error: attachment data"))?;
        total += bytes.len();
        match (a.kind.as_str(), image_mime(&a.mime)) {
            ("image", Some(mime)) if image.is_none() => {
                let format = mime.trim_start_matches("image/").replace("jpeg", "jpg");
                image = Some(Value::Array(vec![Value::Str(format), Value::Bin(bytes)]));
            }
            ("audio", _) if audio.is_none() && a.mime == "audio/ogg" => {
                audio = Some(Value::Array(vec![
                    Value::UInt(AM_OPUS_OGG as u64),
                    Value::Bin(bytes),
                ]));
            }
            ("audio", _) if a.mime.starts_with("audio/x-codec2") => {
                let mode = MODES
                    .iter()
                    .find(|&&(id, rate, _, _)| {
                        audio.is_none()
                            && a.mime == format!("audio/x-codec2;rate={rate}")
                            && codec2_mode(id, bytes.len()).is_some()
                    })
                    .ok_or_else(|| err("rns_error: invalid codec2"))?;
                audio = Some(Value::Array(vec![Value::UInt(mode.0), Value::Bin(bytes)]));
            }
            ("image" | "file" | "audio", _) => files.push(Value::Array(vec![
                Value::Str(file_name(&a.name)),
                Value::Bin(bytes),
            ])),
            _ => return Err(err("rns_error: attachment kind")),
        }
    }
    if total > MAX_ATTACHMENT_BYTES {
        return Err(err("rns_too_large"));
    }
    let mut fields = Vec::new();
    if let Some(img) = image {
        fields.push((Value::UInt(FIELD_IMAGE as u64), img));
    }
    if let Some(voice) = audio {
        fields.push((Value::UInt(FIELD_AUDIO as u64), voice));
    }
    if !files.is_empty() {
        fields.push((
            Value::UInt(FIELD_FILE_ATTACHMENTS as u64),
            Value::Array(files),
        ));
    }
    Ok(fields)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sideband_raw_audio_roundtrips_only_complete_bounded_frames() {
        for (mode, rate, bytes, fps) in MODES {
            for size in [
                0,
                bytes - 1,
                bytes,
                120 * fps * bytes,
                (120 * fps + 1) * bytes,
            ] {
                let audio = Attachment {
                    kind: "audio".into(),
                    name: format!("voice-{rate}.c2"),
                    mime: format!("audio/x-codec2;rate={rate}"),
                    data: b64(&vec![1; size]),
                };
                let raw = vec![(
                    Value::UInt(FIELD_AUDIO.into()),
                    Value::Array(vec![Value::UInt(mode), Value::Bin(vec![1; size])]),
                )];
                let encoded = fields_of(std::slice::from_ref(&audio));
                if size == bytes || size == 120 * fps * bytes {
                    assert_eq!(encoded.unwrap(), raw);
                    assert_eq!(attachments_of(&raw), (vec![audio], String::new()));
                } else {
                    assert!(encoded.is_err());
                    assert_eq!(attachments_of(&raw), (vec![], "🎤".into()));
                }
            }
        }
        for mode in [0, 1, 2, 10, 255] {
            let data = vec![(
                Value::UInt(FIELD_AUDIO.into()),
                Value::Array(vec![Value::UInt(mode), Value::Bin(vec![1; 8])]),
            )];
            assert_eq!(attachments_of(&data), (vec![], "🎤".into()));
        }
    }
}
