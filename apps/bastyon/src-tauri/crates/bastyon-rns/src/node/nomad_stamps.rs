//! RNS 1.6 link requests. Keep expensive work off the network driver.
//! The link layer is pinned by lxmf-rs. Use upstream stamp generation and
//! pass the two fresh ephemeral keys to rns-core 0.1.13 in constructor order.
use super::*;
use rns_stamp_core::{
    constants as wire,
    stamp::{self, StampCost},
};
use rns_stamp_crypto::{
    ed25519::Ed25519PrivateKey, identity::generate_stamped_key_until, OsRng as SystemRng,
};
use zeroize::Zeroizing;

pub(super) fn split(data: &[u8]) -> (&[u8], Option<StampCost>) {
    if let Some((body, [wire::EXT_PAYLOAD_MARKER, _, _stamp @ .., fraction, anchor])) =
        data.split_last_chunk::<{ wire::EXT_PAYLOAD_LENGTH }>()
    {
        if let Some(cost) = stamp::link_cost_from_ext_bytes(*fraction, *anchor) {
            return (body, Some(cost));
        }
    }
    (data, None)
}

struct OneLink {
    exchange: Option<Zeroizing<[u8; 32]>>,
    signing: Option<Zeroizing<[u8; 32]>>,
}

impl rns_crypto::Rng for OneLink {
    fn fill_bytes(&mut self, dest: &mut [u8]) {
        if dest.len() == 32 {
            if let Some(key) = self.exchange.take().or_else(|| self.signing.take()) {
                dest.copy_from_slice(key.as_ref());
                return;
            }
        }
        OsRng.fill_bytes(dest)
    }
}

pub(super) fn keys(
    running: &AtomicBool,
    dest: &[u8; 16],
    data: &[u8],
    deadline: Instant,
) -> Result<Option<Box<dyn rns_crypto::Rng + Send>>, String> {
    let Some(cost) = split(data).1 else {
        return Ok(None);
    };
    if cost == StampCost::ZERO {
        return Ok(None);
    }
    if cost > StampCost::from_whole(MAX_STAMP_COST.into()) {
        return Err(err("rns_stamp_too_expensive"));
    }
    let deadline = deadline.min(Instant::now() + Duration::from_secs(wire::LINK_STAMP_TIMEOUT));
    let signing = Ed25519PrivateKey::generate(&mut SystemRng);
    let material = stamp::link_request_stamp_material(dest, &signing.public_key().public_bytes());
    let (exchange, _, _) = generate_stamped_key_until(&mut SystemRng, &material, cost, &mut || {
        !running.load(Ordering::Relaxed) || Instant::now() >= deadline
    })
    .ok_or_else(|| err("rns_timeout"))?;
    Ok(Some(Box::new(OneLink {
        exchange: Some(Zeroizing::new(exchange.private_bytes())),
        signing: Some(Zeroizing::new(signing.private_bytes())),
    })))
}

#[test]
fn stamped_site_keeps_its_name() {
    let mut data = b"Forum".to_vec();
    let cost = StampCost::from_f64(17.8);
    data.extend(stamp::announce_ext_payload(
        &[42; wire::STAMP_LENGTH],
        0,
        cost,
    ));
    assert_eq!(split(&data), (&b"Forum"[..], Some(cost)));
    assert_eq!(split(&data[..10]), (&data[..10], None));
}

// The public destination stamp belongs to the site identity, not the page.
// Generate it once per node runtime on a worker, never on the packet loop.
// Follows rns-rs 41089f47, rns-net/src/stamps.rs (Reticulum License).
pub(super) fn announce(c: &Arc<Ctx>, dest: Destination, name: String, enabled: Arc<AtomicBool>) {
    let weak = Arc::downgrade(c);
    let Some(public) = c.identity.get_public_key() else {
        return;
    };
    let material = stamp::destination_stamp_material(
        &dest.hash.0,
        &public,
        &rns_core::destination::name_hash(NOMADNET, &["node"]),
    );
    let _ = thread::Builder::new()
        .name("nomad-announce".into())
        .spawn(move || {
            let Some(ctx) = weak.upgrade() else { return };
            let active =
                || enabled.load(Ordering::Acquire) && ctx.hub.running.load(Ordering::Acquire);
            let mut cache = lock(&ctx.nomad.announce_stamp);
            if cache.is_none() {
                *cache = destination_stamp(&material, active).map(|s| s.to_vec());
            }
            let Some(value) = cache.as_deref() else {
                return;
            };
            let mut data = name.into_bytes();
            data.extend(stamp::announce_ext_payload(value, 0, StampCost::ZERO));
            drop(cache);
            // Serialise with unpublish/replacement, including cancellation while
            // working on a previous snapshot. Never advertise after shutdown.
            let _guard = lock(&ctx.nomad.site);
            if active() {
                if let Ok(node) = ctx.node() {
                    let _ = node.announce(&dest, &ctx.identity, Some(&data));
                }
            }
        });
}

pub(super) fn destination_stamp(
    material: &[u8],
    active: impl Fn() -> bool,
) -> Option<[u8; wire::STAMP_LENGTH]> {
    use rns_stamp_crypto::Rng;
    let deadline = Instant::now() + Duration::from_secs(120);
    let mut batch = [0u8; wire::STAMP_LENGTH * 256];
    while active() && Instant::now() < deadline {
        SystemRng.fill_bytes(&mut batch);
        if let Some(value) = batch
            .chunks_exact(wire::STAMP_LENGTH)
            .find(|v| stamp::stamp_valid(v, wire::DESTINATION_STAMP_COST, material))
        {
            return value.try_into().ok();
        }
    }
    None
}
