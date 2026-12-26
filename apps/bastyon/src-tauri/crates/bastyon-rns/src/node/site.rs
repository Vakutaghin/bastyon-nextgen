//! Publishing is an explicit in-memory snapshot. A peer never supplies a
//! filesystem path. Stopping the node drops both routes and guest posts.
use super::nomad::field;
use super::*;
use rns_net::RequestResponse;
use serde_json::{json, Value as Json};

#[derive(Default)]
pub(super) struct State {
    current: Option<Arc<Mutex<Snapshot>>>,
}

struct Snapshot {
    active: bool,
    announce: Arc<AtomicBool>,
    name: String,
    page: String,
    assets: HashMap<String, Vec<u8>>,
    allow: HashSet<[u8; 16]>,
    board: bool,
    posts: VecDeque<String>,
    requests: VecDeque<Instant>,
    last_write: Option<Instant>,
}

fn valid_asset(path: &str) -> bool {
    let Some((kind, name)) = path.strip_prefix('/').and_then(|s| s.split_once('/')) else {
        return false;
    };
    if !matches!(kind, "file" | "media" | "page")
        || name.is_empty()
        || name.len() > 128
        || name.starts_with('.')
        || name.ends_with('.')
        || name.to_lowercase().ends_with(".allowed")
        || name.contains("..")
        || !name
            .chars()
            .all(|ch| ch.is_alphanumeric() || "-._".contains(ch))
    {
        return false;
    }
    match kind {
        "page" => name.ends_with(".mu") && name != "index.mu",
        "media" => matches!(
            name.rsplit('.').next(),
            Some("webp" | "png" | "jpg" | "jpeg")
        ),
        _ => true,
    }
}

fn message(text: &str) -> RequestResponse {
    RequestResponse::Bytes(msgpack::pack(&Value::Bin(text.as_bytes().to_vec())))
}
fn entry(body: &Value, key: &str) -> Option<String> {
    let Value::Map(entries) = body else {
        return None;
    };
    entries
        .iter()
        .find(|(k, _)| k.as_str() == Some(key))
        .and_then(|(_, v)| text_of(v))
}

impl Snapshot {
    fn parse(a: &Json) -> Result<Self, String> {
        let name = field(a, "name")?.trim();
        let page = field(a, "page")?;
        let allow = a["allow"].as_array().ok_or_else(|| err("bad_args"))?;
        if name.is_empty()
            || name.len() > 80
            || name.chars().any(char::is_control)
            || page.len() > 256 * 1024
            || allow.len() > 128
        {
            return Err(err("bad_args"));
        }
        let allow = allow
            .iter()
            .map(|v| crate::types::parse_hash::<16>(v.as_str().unwrap_or("")))
            .collect::<Result<HashSet<_>, _>>()?;
        let mut assets = HashMap::new();
        let mut size = 0;
        for asset in a["assets"].as_array().ok_or_else(|| err("bad_args"))? {
            let path = field(asset, "path")?;
            if !valid_asset(path) || assets.contains_key(path) || assets.len() >= 24 {
                return Err(err("rns_bad_path"));
            }
            let encoded = field(asset, "data")?;
            if encoded.len() > 3 * 1024 * 1024 {
                return Err(err("rns_response_too_large"));
            }
            let bytes = base64::engine::general_purpose::STANDARD
                .decode(encoded)
                .map_err(|_| err("bad_args"))?;
            size += bytes.len();
            if size > 4 * 1024 * 1024
                || bytes.len() > 2 * 1024 * 1024
                || (path.starts_with("/page/")
                    && (bytes.len() > 256 * 1024 || std::str::from_utf8(&bytes).is_err()))
            {
                return Err(err("rns_response_too_large"));
            }
            assets.insert(path.to_owned(), bytes);
        }
        Ok(Self {
            active: true,
            announce: Arc::new(AtomicBool::new(true)),
            name: name.into(),
            page: page.into(),
            assets,
            allow,
            board: a["board"] == true,
            posts: VecDeque::new(),
            requests: VecDeque::new(),
            last_write: None,
        })
    }

    fn serve(&mut self, path: &str, raw: &[u8], user: Option<[u8; 16]>) -> Option<RequestResponse> {
        if !self.active || raw.len() > 2048 {
            return None;
        }
        let now = Instant::now();
        self.requests
            .retain(|t| now.duration_since(*t) < Duration::from_secs(60));
        if self.requests.len() >= 60 {
            return None;
        }
        self.requests.push_back(now);
        if !self.allow.is_empty() && !user.is_some_and(|id| self.allow.contains(&id)) {
            return Some(message(">Request Not Allowed"));
        }
        if path == "/page/index.mu" {
            if !self.board {
                return Some(message(&self.page));
            }
            let mut out = format!("#!c=0\n{}\n-\n", self.page);
            if let Ok(data) = msgpack::unpack_exact(raw) {
                if let Some(post) = entry(&data, "field_post") {
                    let cleaned: String = post
                        .trim()
                        .chars()
                        .filter(|c| {
                            !c.is_control() && !matches!(c, '`' | '\\' | '\u{2028}' | '\u{2029}')
                        })
                        .take(180)
                        .collect();
                    if !cleaned.is_empty()
                        && self
                            .last_write
                            .is_none_or(|t| now.duration_since(t) >= Duration::from_secs(5))
                    {
                        if self.posts.len() >= 50 {
                            self.posts.pop_front();
                        }
                        self.posts.push_back(cleaned);
                        self.last_write = Some(now);
                    } else {
                        out.push_str("Post rejected\n")
                    }
                }
            }
            for post in &self.posts {
                out.push_str(&format!("* {post}\n"));
            }
            out.push_str("`<24|post`> `[Send`:/page/index.mu`post]");
            return Some(message(&out));
        }
        let media;
        let path = if path == "/media" {
            media = entry(&msgpack::unpack_exact(raw).ok()?, "path")?;
            if !media.starts_with("/media/") {
                return None;
            }
            media.as_str()
        } else {
            path
        };
        let data = self.assets.get(path)?;
        if path.starts_with("/page/") {
            return Some(message(std::str::from_utf8(data).ok()?));
        }
        let name = path.rsplit('/').next()?.as_bytes();
        Some(RequestResponse::File {
            data: data.clone(),
            metadata: msgpack::pack(&Value::Map(vec![(
                Value::Str("name".into()),
                Value::Bin(name.into()),
            )])),
        })
    }
}

pub(super) fn command(c: &Arc<Ctx>, op: &str, a: &Json) -> Result<Json, String> {
    let node = c.node()?;
    let mut state = lock(&c.nomad.site);
    let id = &c.identity;
    let dest = Destination::single_in(NOMADNET, &["node"], IdentityHash(*id.hash()));
    let hash = dest.hash.0;
    if op == "publish" {
        let mut site = Snapshot::parse(a)?;
        let mut paths = vec!["/page/index.mu".into(), "/media".into()];
        paths.extend(
            site.assets
                .keys()
                .filter(|s| !s.starts_with("/media/"))
                .cloned(),
        );
        if let Some(prev) = state.current.take() {
            let mut prev = lock(&prev);
            prev.active = false;
            prev.announce.store(false, Ordering::Release);
            if site.board && site.allow == prev.allow {
                site.posts = std::mem::take(&mut prev.posts);
            }
        }
        let name = site.name.clone();
        let shared = Arc::new(Mutex::new(site));
        let view = Arc::clone(&shared);
        let prv = id.get_private_key().ok_or_else(|| err("rns_error"))?;
        let public = id.get_public_key().ok_or_else(|| err("rns_error"))?;
        node.register_link_destination(
            hash,
            prv[32..].try_into().unwrap(),
            public[32..].try_into().unwrap(),
            0,
        )
        .map_err(not_running)?;
        node.register_destination(hash, 1).map_err(not_running)?;
        node.site_routes(
            hash,
            paths,
            Arc::new(move |path, data, remote| lock(&view).serve(path, data, remote)),
        )
        .map_err(not_running)?;
        if let Err(e) = node.announce(&dest, id, Some(name.as_bytes())) {
            lock(&shared).active = false;
            return Err(not_running(e));
        }
        nomad_stamps::announce(c, dest, name, Arc::clone(&lock(&shared).announce));
        state.current = Some(shared);
    } else if op == "unpublish" {
        if let Some(prev) = state.current.take() {
            let mut old = lock(&prev);
            old.active = false;
            old.announce.store(false, Ordering::Release);
        }
        node.site_routes(hash, vec![], Arc::new(|_, _, _| None))
            .map_err(not_running)?;
        node.deregister_link_destination(hash)
            .map_err(not_running)?;
        node.deregister_destination(hash).map_err(not_running)?;
    } else if op == "clearBoard" {
        if let Some(prev) = &state.current {
            lock(prev).posts.clear();
        }
    }
    let mut response = json!({"active":state.current.is_some(),"address":hex::encode(hash)});
    if let Some(prev) = &state.current {
        let site = lock(prev);
        response["posts"] = json!(site.posts);
        response["name"] = json!(site.name);
    }
    Ok(response)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn assets_and_board() {
        for p in [
            "/file/../x",
            "/file/.hidden",
            "/file/x.allowed",
            "/media/a.svg",
            "/page/index.mu",
            "/file/a%2fb",
            "/file/a\\b",
        ] {
            assert!(!valid_asset(p))
        }
        let mut s=Snapshot::parse(&json!({"name":"Lab","allow":[hex::encode([1;16])],"assets":[],"page":"hello","board":true})).unwrap();
        let raw = msgpack::pack(&Value::Map(vec![(
            Value::Str("field_post".into()),
            Value::Str("test\n`!".into()),
        )]));
        for user in [None, Some([2; 16])] {
            assert_eq!(
                s.serve("/page/index.mu", &raw, user),
                Some(message(">Request Not Allowed"))
            );
        }
        for _ in 0..2 {
            s.serve("/page/index.mu", &raw, Some([1; 16]));
        }
        assert_eq!(s.posts.len(), 1);
        assert_eq!(s.posts[0], "test!");
        s.active = false;
        assert_eq!(s.serve("/page/index.mu", &raw, Some([1; 16])), None);
    }
}
