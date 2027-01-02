//! RNS 1.6 validates a reusable public stamp on lxmf.delivery announcements.
//! A fresh identity stays usable on legacy links while its first stamp is built.
use super::*;
use lxmf_core::constants::SF_COMPRESSION;
use rns_stamp_core::{
    constants as wire,
    stamp::{self, StampCost},
};
use std::sync::OnceLock;

// Keep the request across polls until the radio cooldown expires. The driver
// may raise the flag again during the announcement, so consume it before sending.
pub(super) fn take_pending(flag: &AtomicBool, online: bool, elapsed: Option<Duration>) -> bool {
    online && elapsed.is_none_or(|t| t >= MIN_REANNOUNCE) && flag.swap(false, Ordering::AcqRel)
}

#[derive(Default)]
pub(super) struct State {
    stamp: OnceLock<[u8; wire::STAMP_LENGTH]>,
    preparing: AtomicBool,
}

impl Ctx {
    fn publish_delivery(&self, stamp: Option<&[u8]>) -> Result<(), String> {
        let dest = Destination::single_in(LXMF, &["delivery"], IdentityHash(*self.identity.hash()));
        // lxmf-rs e84fe34, LxmRouter::build_delivery_announce_data (private).
        let mut data = {
            let router = self.router();
            msgpack::pack(&Value::Array(vec![
                router
                    .display_name
                    .as_ref()
                    .map_or(Value::Nil, |n| Value::Bin(n.as_bytes().to_vec())),
                router
                    .delivery_stamp_cost
                    .map_or(Value::Nil, |c| Value::UInt(c.into())),
                Value::Array(vec![Value::UInt(SF_COMPRESSION.into())]),
            ]))
        };
        if let Some(s) = stamp {
            data.extend(stamp::announce_ext_payload(s, 0, StampCost::ZERO));
        }
        self.node()?
            .announce(&dest, &self.identity, Some(&data))
            .map_err(not_running)
    }

    pub(super) fn announce(self: &Arc<Self>) -> Result<(), String> {
        let state = &self.delivery_announce;
        if let Some(value) = state.stamp.get() {
            return self.publish_delivery(Some(value));
        }
        if state.preparing.swap(true, Ordering::AcqRel) {
            return Ok(());
        }
        let result = self.start_announce();
        if result.is_err() || state.stamp.get().is_some() {
            state.preparing.store(false, Ordering::Release);
        }
        result
    }

    fn start_announce(self: &Arc<Self>) -> Result<(), String> {
        let material = stamp::destination_stamp_material(
            &self.delivery_hash,
            &self
                .identity
                .get_public_key()
                .ok_or_else(|| err("rns_bad_key"))?,
            &rns_core::destination::name_hash(LXMF, &["delivery"]),
        );
        let path = self.nomad.dir.join("lxmf.delivery.stamp");
        if let Ok(bytes) = std::fs::read(&path) {
            if let Ok(value) = <[u8; wire::STAMP_LENGTH]>::try_from(bytes) {
                if stamp::stamp_valid(&value, wire::DESTINATION_STAMP_COST, &material) {
                    let _ = self.delivery_announce.stamp.set(value);
                    return self.publish_delivery(Some(&value));
                }
            }
        }
        self.publish_delivery(None)?;
        let ctx = self.clone();
        thread::Builder::new()
            .name("lxmf-announce".into())
            .spawn(move || {
                let running = || ctx.hub.running.load(Ordering::Acquire);
                if let Some(value) = nomad_stamps::destination_stamp(&material, running) {
                    if running() {
                        // Only the public, reusable stamp is stored. Validate against
                        // the current address on every restart, including account changes.
                        if std::fs::write(path, value).is_err() {
                            log::warn!("rns: cannot cache delivery stamp");
                        }
                        let _ = ctx.delivery_announce.stamp.set(value);
                        if let Err(e) = ctx.publish_delivery(Some(&value)) {
                            log::warn!("rns: stamped delivery announcement: {e}");
                        }
                    }
                } else if running() {
                    log::warn!("rns: delivery stamp timeout");
                }
                ctx.delivery_announce
                    .preparing
                    .store(false, Ordering::Release);
            })
            .map_err(|e| format!("rns_error: {e}"))?;
        Ok(())
    }
}

#[test]
fn late_interface_waits_for_cooldown_then_announces_once() {
    let pending = AtomicBool::new(true);
    assert!(take_pending(&pending, true, None));
    pending.store(true, Ordering::Release);
    assert!(!take_pending(&pending, true, Some(IFACES_EVERY)));
    assert!(!take_pending(&pending, false, Some(MIN_REANNOUNCE)));
    assert!(take_pending(&pending, true, Some(MIN_REANNOUNCE)));
    assert!(!take_pending(&pending, true, Some(MIN_REANNOUNCE)));
}
