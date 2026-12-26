//! RRC v1 over dedicated identified Reticulum links. Never pass room
//! packets to the LXMF router, and never persist room keys.
use super::nomad::field;
use super::*;
use ciborium::Value as Cbor;
use rns_crypto::Rng;
use serde_json::{json, Value as Json};

type Hash = [u8; 16];
struct Session {
    link: Hash,
    events: VecDeque<Json>,
    ready: bool,
}
#[derive(Default)]
pub(super) struct Rooms {
    sessions: HashMap<Hash, Session>,
}

fn get(packet: &Cbor, key: u8) -> Option<&Cbor> {
    packet
        .as_map()?
        .iter()
        .find(|(k, _)| k == &Cbor::from(key))
        .map(|(_, v)| v)
}

fn decode(data: &[u8]) -> Option<(u8, Json)> {
    if data.len() > 4096 {
        return None;
    }
    let mut input = data;
    let v: Cbor = ciborium::de::from_reader_with_recursion_limit(&mut input, 8).ok()?;
    if !input.is_empty() || get(&v, 0)? != &Cbor::from(1) {
        return None;
    }
    let kind = u8::try_from(get(&v, 1)?.as_integer()?).ok()?;
    let text = |k| get(&v, k).and_then(Cbor::as_text).unwrap_or("");
    let bytes = |k| {
        get(&v, k)
            .and_then(Cbor::as_bytes)
            .map(hex::encode)
            .unwrap_or_default()
    };
    let members: Vec<_> = get(&v, 6)
        .and_then(Cbor::as_array)
        .into_iter()
        .flatten()
        .filter_map(Cbor::as_bytes)
        .map(hex::encode)
        .collect();
    Some((
        kind,
        json!({"kind":kind,"id":bytes(2),"src":bytes(4),"room":text(5),"body":text(6),"nick":text(7),"members":members,"ping":bytes(6)}),
    ))
}
impl Rooms {
    pub fn receive(&mut self, id: Hash, data: &[u8]) -> bool {
        let Some(s) = self.sessions.values_mut().find(|s| s.link == id) else {
            return false;
        };
        if let Some((kind, event)) = decode(data) {
            if kind == 2 {
                s.ready = true;
            }
            if s.events.len() >= 128 {
                s.events.pop_front();
            }
            s.events.push_back(event);
        }
        true
    }
}

fn send(
    c: &Ctx,
    link: Hash,
    kind: u8,
    room: &str,
    nick: &str,
    body: Option<Cbor>,
) -> Result<String, String> {
    let mut id = [0u8; 8];
    OsRng.fill_bytes(&mut id);
    let mut map = vec![
        (0.into(), 1.into()),
        (1.into(), kind.into()),
        (2.into(), Cbor::Bytes(id.into())),
        (3.into(), ((now_timestamp() * 1000.) as u64).into()),
        (4.into(), Cbor::Bytes(c.identity.hash().to_vec())),
    ];
    if !room.is_empty() {
        map.push((5.into(), room.into()));
    }
    if !nick.is_empty() {
        map.push((7.into(), nick.into()));
    }
    if let Some(value) = body {
        map.push((6.into(), value));
    }
    let mut data = Vec::new();
    ciborium::ser::into_writer(&Cbor::Map(map), &mut data).map_err(|_| err("bad_args"))?;
    if data.len() > 380 {
        return Err(err("rns_response_too_large"));
    }
    c.node()?.send_on_link(link, data, 0).map_err(not_running)?;
    Ok(hex::encode(id))
}

pub(super) fn command(c: &Ctx, op: &str, a: &Json) -> Result<Json, String> {
    let hash = crate::types::parse_hash::<16>(field(a, "hub")?)?;
    let nick = a["nick"].as_str().unwrap_or("").trim();
    let room = a["room"].as_str().unwrap_or("").trim().to_lowercase();
    if nick.len() > 32 || room.len() > 64 || room.chars().any(char::is_whitespace) {
        return Err(err("bad_args"));
    }
    let rooms = &c.hub.rooms;
    if op == "disconnect" || op == "connect" {
        let prior = lock(rooms).sessions.remove(&hash);
        if let Some(s) = prior {
            c.close_link(s.link);
        }
        if op == "disconnect" {
            return Ok(json!({}));
        }
        if lock(rooms).sessions.len() >= 8 {
            return Err(err("rns_error: busy"));
        }
        c.await_path(hash, Instant::now() + LINK_TIMEOUT)?;
        let known = c
            .node()?
            .recall_identity(&DestHash(hash))
            .map_err(not_running)?
            .ok_or_else(|| err("rns_no_path"))?;
        if hash != dest_hash("rrc", &["hub"], &known.identity_hash.0) {
            return Err(err("bad_address"));
        }
        let link = c.open_link(hash, LINK_TIMEOUT)?;
        let previous = lock(rooms).sessions.insert(
            hash,
            Session {
                link,
                events: VecDeque::new(),
                ready: false,
            },
        );
        if let Some(s) = previous {
            c.close_link(s.link);
        }
        let result = (|| {
            c.node()?
                .identify_on_link(
                    link,
                    c.identity
                        .get_private_key()
                        .ok_or_else(|| err("rns_error"))?,
                )
                .map_err(not_running)?;
            for _ in 0..5 {
                let caps = Cbor::Map(vec![(0.into(), false.into()), (1.into(), true.into())]);
                let body = Cbor::Map(vec![
                    (0.into(), "Bastyon".into()),
                    (1.into(), "1".into()),
                    (2.into(), caps),
                ]);
                send(c, link, 1, "", nick, Some(body))?;
                for _ in 0..30 {
                    thread::sleep(Duration::from_millis(100));
                    if c.hub.book().closed.contains(&link) {
                        return Err(err("rns_link_closed"));
                    }
                    let rooms = lock(rooms);
                    let s = rooms
                        .sessions
                        .get(&hash)
                        .filter(|s| s.link == link)
                        .ok_or_else(|| err("cancelled"))?;
                    if s.ready {
                        return Ok(json!({"connected":true}));
                    }
                }
            }
            Err(err("rns_timeout"))
        })();
        if result.is_err() {
            lock(rooms).sessions.retain(|_, s| s.link != link);
            c.close_link(link);
        }
        return result;
    }
    let (link, events) = {
        let mut rooms = lock(rooms);
        let s = rooms
            .sessions
            .get_mut(&hash)
            .filter(|s| s.ready)
            .ok_or_else(|| err("rns_link_closed"))?;
        let events = if op == "poll" {
            std::mem::take(&mut s.events)
        } else {
            VecDeque::new()
        };
        (s.link, events)
    };
    if c.hub.book().closed.contains(&link) {
        return Err(err("rns_link_closed"));
    }
    if op == "poll" {
        for e in &events {
            if e["kind"] == 30 {
                let ping = hex::decode(e["ping"].as_str().unwrap_or("")).unwrap_or_default();
                send(c, link, 31, "", "", Some(Cbor::Bytes(ping)))?;
            }
        }
        return Ok(json!({"events":events}));
    }
    let text = a["text"].as_str().unwrap_or("");
    let kind = match a["kind"].as_u64() {
        Some(n @ (10 | 12)) if !room.is_empty() => n as u8,
        Some(n @ (20 | 22))
            if !text.trim().is_empty() && (!room.is_empty() || text.starts_with('/')) =>
        {
            n as u8
        }
        _ => return Err(err("bad_args")),
    };
    let id = send(
        c,
        link,
        kind,
        &room,
        nick,
        (!text.is_empty()).then(|| text.into()),
    )?;
    Ok(json!({"id":id}))
}

#[test]
fn rejects_broken_cbor() {
    for malformed in [&[][..], &[0xff], &[0xa1, 0, 2], &[0x81; 128]] {
        assert!(decode(malformed).is_none())
    }
}
