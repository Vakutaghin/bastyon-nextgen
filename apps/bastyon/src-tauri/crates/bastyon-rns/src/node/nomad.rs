use super::*;
use serde_json::{json, Value as Json};
use std::io::{Read, Seek, SeekFrom, Write};
use tempfile::NamedTempFile;

pub(super) struct State {
    pub dir: PathBuf,
    pub site: Mutex<site::State>,
    pub(super) announce_stamp: Mutex<Option<Vec<u8>>>,
    transfer: Mutex<Option<(String, Option<LinkId>, bool)>>,
}
const PREFIX: &str = ".nomad-";
impl State {
    pub fn new(dir: PathBuf) -> Self {
        if let Ok(items) = std::fs::read_dir(&dir) {
            for entry in items.flatten() {
                if entry
                    .file_name()
                    .to_str()
                    .is_some_and(|s| s.starts_with(PREFIX) && s.ends_with(".part"))
                {
                    let _ = std::fs::remove_file(entry.path());
                }
            }
        }
        Self {
            dir,
            site: Mutex::default(),
            announce_stamp: Mutex::default(),
            transfer: Mutex::default(),
        }
    }
}

fn io(e: std::io::Error) -> String {
    format!("rns_error: {e}")
}
pub(super) fn field<'a>(a: &'a Json, k: &str) -> Result<&'a str, String> {
    a[k].as_str().ok_or_else(|| err("bad_args"))
}

impl Handle {
    pub fn nomad(&self, a: Json) -> Result<Json, String> {
        let c = &self.ctx;
        c.node()?;
        if field(&a, "owner")? != hex::encode(c.identity.hash()) {
            return Err(err("rns_not_running"));
        }
        let op = field(&a, "op")?;
        match op {
            "space" => Ok(json!({"free":fs2::available_space(&c.nomad.dir).map_err(io)?})),
            "cancel" => {
                let mut active = lock(&c.nomad.transfer);
                if let Some((token, link, cancel)) = active.as_mut() {
                    if token == field(&a, "token")? {
                        *cancel = true;
                        if let Some(link) = link {
                            c.hub.book().transfer_errors.insert(link.0, "cancelled");
                            c.hub.cv.notify_all();
                        }
                    }
                }
                Ok(json!({}))
            }
            "page" | "media" | "download" => {
                let node = crate::types::parse_hash::<16>(field(&a, "node")?)?;
                let path = field(&a, "path")?;
                let identify = a["identify"] == true;
                if !path.starts_with('/') || path.len() > 255 || path.chars().any(char::is_control)
                {
                    return Err(err("rns_bad_path"));
                }
                if op == "download" {
                    let token = field(&a, "token")?;
                    {
                        let mut active = lock(&c.nomad.transfer);
                        if active.is_some() {
                            return Err(err("rns_error: busy"));
                        }
                        *active = Some((token.to_string(), None, false));
                    }
                    let result = self.stage(node, path, identify);
                    let cancelled = lock(&c.nomad.transfer).take().is_some_and(|t| t.2);
                    if cancelled {
                        if let Ok(value) = result {
                            if let Some(path) = value["path"].as_str() {
                                let _ = std::fs::remove_file(path);
                            }
                        }
                        return Ok(json!({"kind":"cancelled"}));
                    }
                    return result;
                }
                let data: HashMap<String, String> =
                    serde_json::from_value(a.get("data").cloned().unwrap_or(json!({})))
                        .map_err(|_| err("bad_args"))?;
                let payload = if op == "media" {
                    Value::Map(vec![
                        (Value::Str("key".into()), Value::Nil),
                        (Value::Str("path".into()), Value::Str(path.into())),
                    ])
                } else if data.is_empty() {
                    Value::Nil
                } else {
                    Value::Map(
                        data.into_iter()
                            .map(|(k, v)| (Value::Str(k), Value::Str(v)))
                            .collect(),
                    )
                };
                if msgpack::pack(&payload).len() > 340 {
                    return Err(err("rns_response_too_large"));
                }
                let (bytes, _) = self.single(
                    node,
                    if op == "media" { "/media" } else { path },
                    identify,
                    &payload,
                    None,
                )?;
                if bytes.len()
                    > if op == "media" {
                        2 * 1024 * 1024
                    } else {
                        512 * 1024
                    }
                {
                    return Err(err("rns_response_too_large"));
                }
                if op == "media" {
                    let Value::Bin(data) =
                        msgpack::unpack_exact(&bytes).map_err(|_| err("rns_bad_response"))?
                    else {
                        return Err(err("rns_bad_response"));
                    };
                    return Ok(
                        json!({"image":base64::engine::general_purpose::STANDARD.encode(data)}),
                    );
                }
                Ok(json!(parse_page(&bytes)?))
            }
            "site" | "publish" | "unpublish" | "clearBoard" => site::command(c, op, &a),
            "connect" | "send" | "poll" | "disconnect" => rrc::command(c, op, &a),
            _ => Err(err("bad_args")),
        }
    }

    // An identified link must never be reused by an anonymous request.
    fn single(
        &self,
        dest: [u8; 16],
        path: &str,
        identify: bool,
        payload: &Value,
        file: Option<std::fs::File>,
    ) -> Result<Response, String> {
        let c = &self.ctx;
        let link = c.open_link(dest, LINK_TIMEOUT)?;
        let result = (|| {
            if file.is_some() {
                let mut active = lock(&c.nomad.transfer);
                if let Some((_, slot, false)) = active.as_mut() {
                    *slot = Some(LinkId(link));
                } else {
                    return Err(err("cancelled"));
                }
            }
            let limit = if file.is_some() {
                64 * 1024 * 1024
            } else if path == "/media" {
                2 * 1024 * 1024 + 64
            } else {
                512 * 1024 + 64
            };
            c.node()?
                .stream_response(link, file, limit)
                .map_err(not_running)?;
            if identify {
                let known = c
                    .node()?
                    .recall_identity(&DestHash(dest))
                    .map_err(not_running)?
                    .ok_or_else(|| err("rns_no_path"))?;
                if dest != dest_hash("nomadnetwork", &["node"], &known.identity_hash.0) {
                    return Err(err("bad_address"));
                }
            }
            if identify {
                c.node()?
                    .identify_on_link(
                        link,
                        c.identity
                            .get_private_key()
                            .ok_or_else(|| err("rns_error"))?,
                    )
                    .map_err(not_running)?;
            }
            c.request(link, path, payload)?;
            c.hub
                .wait_transfer(link, PAGE_TIMEOUT, TRANSFER_MAX)
                .unwrap_or(Err("rns_timeout"))
                .map_err(err)
        })();
        c.close_link(link);
        result
    }

    fn stage(&self, node: [u8; 16], path: &str, identify: bool) -> Result<Json, String> {
        let dir = &self.ctx.nomad.dir;
        let mut temp = tempfile::Builder::new()
            .prefix(PREFIX)
            .suffix(".part")
            .tempfile_in(dir)
            .map_err(io)?;
        let (bytes, meta) = self.single(
            node,
            path,
            identify,
            &Value::Nil,
            Some(temp.as_file().try_clone().map_err(io)?),
        )?;
        let name = if bytes.is_empty() {
            // RNS file resources carry raw bytes and metadata. Older peers
            // wrap the data in a MessagePack response.
            if let Some(meta) = meta {
                let Download::File { name, .. } = parse_download(&[0xc4, 0], Some(&meta), path)?
                else {
                    return Err(err("rns_bad_response"));
                };
                name
            } else {
                unpack_legacy(&mut temp, path)?
            }
        } else {
            match parse_download(&bytes, meta.as_deref(), path)? {
                Download::Page(page) => {
                    return Ok(json!({"kind":"page","content":page.content,"binary":page.binary}))
                }
                Download::File { name, data } => {
                    temp.write_all(&data).map_err(io)?;
                    name
                }
            }
        };
        temp.as_file().sync_all().map_err(io)?;
        let size = temp.as_file().metadata().map_err(io)?.len();
        let (_, path) = temp.keep().map_err(|e| io(e.error))?;
        let name = file_name(&name).replace([':', '*', '?', '"', '<', '>', '|'], "_");
        Ok(json!({"kind":"file","name":name,"path":path,"size":size}))
    }
}

// Parse only a bounded envelope. Move the body in place in fixed-size chunks.
fn unpack_legacy(temp: &mut NamedTempFile, path: &str) -> Result<String, String> {
    let len = temp.as_file().metadata().map_err(io)?.len();
    temp.rewind().map_err(io)?;
    let mut hdr = [0u8; 1024];
    let n = temp.read(&mut hdr).map_err(io)?;
    let mut bytes = &hdr[..n];
    let bad = || err("rns_bad_response");
    if !bytes.starts_with(&[0x92, 0xc4, 16]) || n < 20 {
        return Err(bad());
    }
    bytes = &bytes[19..];
    let mut name = file_name(path);
    if bytes[0] == 0x92 {
        bytes = &bytes[1..];
        let count = match bytes.first().ok_or_else(bad)? {
            v @ 0xa0..=0xbf => 1 + (*v as usize & 31),
            0xd9 | 0xc4 => 2 + *bytes.get(1).ok_or_else(bad)? as usize,
            _ => return Err(bad()),
        };
        let v = msgpack::unpack_exact(bytes.get(..count).ok_or_else(bad)?).map_err(|_| bad())?;
        name = file_name(&text_of(&v).ok_or_else(bad)?);
        bytes = &bytes[count..];
    }
    let width = match bytes.first() {
        Some(0xc4) => 1,
        Some(0xc5) => 2,
        Some(0xc6) => 4,
        _ => return Err(bad()),
    };
    let size = bytes
        .get(1..=width)
        .ok_or_else(bad)?
        .iter()
        .fold(0u64, |v, b| v * 256 + *b as u64);
    let skip = (n - bytes.len() + width + 1) as u64;
    if skip + size != len {
        return Err(bad());
    }
    let mut buf = vec![0; 65536];
    let mut pos = 0;
    while pos < size {
        temp.seek(SeekFrom::Start(pos + skip)).map_err(io)?;
        let count = temp.read(&mut buf).map_err(io)?;
        if count == 0 {
            return Err(bad());
        }
        temp.seek(SeekFrom::Start(pos)).map_err(io)?;
        temp.write_all(&buf[..count]).map_err(io)?;
        pos += count as u64;
    }
    temp.as_file().set_len(size).map_err(io)?;
    Ok(name)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn legacy_body_is_moved_without_the_header() {
        let body = vec![42; 180_001];
        let mut input = NamedTempFile::new().unwrap();
        let data = msgpack::pack(&Value::Array(vec![
            Value::Bin(vec![1; 16]),
            Value::Array(vec![
                Value::Str("../test.bin".into()),
                Value::Bin(body.clone()),
            ]),
        ]));
        input.write_all(&data[..data.len() - 1]).unwrap();
        assert!(unpack_legacy(&mut input, "/file/a").is_err());
        input.seek(SeekFrom::End(0)).unwrap();
        input.write_all(&[42]).unwrap();
        assert_eq!(unpack_legacy(&mut input, "/file/a").unwrap(), "test.bin");
        assert_eq!(std::fs::read(input.path()).unwrap(), body);
    }
    #[test]
    fn startup_preserves_unrelated_files() {
        let root = tempfile::tempdir().unwrap();
        for name in [".nomad-abc.part", "file.part", ".nomad-backup"] {
            std::fs::write(root.path().join(name), b"old").unwrap();
        }
        let _ = State::new(root.path().into());
        assert!(!root.path().join(".nomad-abc.part").exists());
        assert!(root.path().join("file.part").exists());
        assert!(root.path().join(".nomad-backup").exists());
    }
}
