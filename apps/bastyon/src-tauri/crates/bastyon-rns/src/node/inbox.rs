//! A first packet can beat the sender's announcement through a relay.
//! lxmf-rs records the message as seen even if its verification key is absent.
//! Defer only local deliveries, then pass them through normal LXMF verification.
use super::*;

const MAX_PENDING: usize = 24;
const MAX_BYTES: usize = 4 * 1024 * 1024;
const WAIT: Duration = Duration::from_secs(120);
// A radio path request or its response may be lost. Retry once per sender
// after both the stamp budget and the normal path response window.
const RETRY_AFTER: Duration = Duration::from_secs(30);

struct Pending {
    source: [u8; 16],
    received: Instant,
    retry: bool,
    data: Vec<u8>,
    method: DeliveryMethod,
    resource: Option<LinkId>,
}

#[derive(Default)]
pub(super) struct Inbox {
    pending: VecDeque<Pending>,
    node: Weak<RnsNode>,
}

impl Inbox {
    pub(super) fn new(node: Weak<RnsNode>) -> Self {
        Self {
            node,
            pending: VecDeque::new(),
        }
    }

    fn request(&self, source: [u8; 16]) {
        if let Some(node) = self.node.upgrade() {
            let _ = node.request_path(&DestHash(source));
        }
    }

    pub(super) fn next(
        &mut self,
        rx: &mpsc::Receiver<Ev>,
        router: &Mutex<LxmRouter>,
        lx: &mut LxmfCallbacks,
    ) -> Option<Ev> {
        loop {
            if self.pending.is_empty() {
                return rx.recv().ok();
            }
            let mut r = lock(router);
            let ready = self.pending.iter().position(|p| {
                p.received.elapsed() >= WAIT || r.identity_cache.contains_key(&p.source)
            });
            if let Some(i) = ready {
                let p = self.pending.remove(i).unwrap();
                if p.received.elapsed() >= WAIT {
                    log::warn!("rns: sender announcement timed out");
                    continue;
                }
                if let Some(link) = p.resource {
                    if delivery_link(&r, link) {
                        drop(r);
                        lx.on_resource_received(link, p.data, None);
                        continue;
                    }
                }
                // A short-lived radio link may already have closed.
                deliver(&mut r, &p.data, p.method);
                continue;
            }
            drop(r);
            if let Some(p) = self
                .pending
                .iter_mut()
                .find(|p| p.retry && p.received.elapsed() >= RETRY_AFTER)
            {
                p.retry = false;
                let source = p.source;
                self.request(source);
            }
            match rx.recv_timeout(TICK) {
                Ok(ev) => return Some(ev),
                Err(mpsc::RecvTimeoutError::Disconnected) => return None,
                Err(mpsc::RecvTimeoutError::Timeout) => continue,
            }
        }
    }

    pub(super) fn receive(
        &mut self,
        router: &Mutex<LxmRouter>,
        link: Option<LinkId>,
        resource: bool,
        data: Vec<u8>,
    ) -> Option<Vec<u8>> {
        let mut r = lock(router);
        let own = r.delivery_dest_hash?;
        let (bytes, method) = if let Some(link) = link {
            if !delivery_link(&r, link) {
                return Some(data); // propagation, site or control traffic
            }
            (data, DeliveryMethod::Direct)
        } else {
            let packet = rns_core::packet::RawPacket::unpack(&data).ok()?;
            if packet.destination_hash != own {
                return None;
            }
            let plain = r.identity.decrypt(&packet.data).ok()?;
            (
                [own.as_slice(), &plain].concat(),
                DeliveryMethod::Opportunistic,
            )
        };
        if !bytes.starts_with(&own) {
            return None;
        }
        let source: [u8; 16] = bytes.get(16..32)?.try_into().ok()?;
        if r.identity_cache.contains_key(&source) {
            if link.is_some() {
                return Some(bytes);
            }
            deliver(&mut r, &bytes, method);
            return None;
        }
        drop(r);
        if self.pending.len() >= MAX_PENDING
            || self.pending.iter().map(|p| p.data.len()).sum::<usize>() + bytes.len() > MAX_BYTES
            || self.pending.iter().any(|p| p.data == bytes)
            || message::unpack(&bytes, None).is_err()
        {
            return None;
        }
        let first = !self.pending.iter().any(|p| p.source == source);
        if first {
            self.request(source);
        }
        self.pending.push_back(Pending {
            source,
            received: Instant::now(),
            retry: first,
            data: bytes,
            method,
            resource: if resource { link } else { None },
        });
        None
    }
}

fn delivery_link(r: &LxmRouter, link: LinkId) -> bool {
    r.link_destinations
        .get(&link.0)
        .is_some_and(|d| Some(*d) == r.delivery_dest_hash)
}

fn deliver(router: &mut LxmRouter, bytes: &[u8], method: DeliveryMethod) {
    router.refresh_blackholed_identities();
    router.lxmf_delivery(bytes, true, ENCRYPTION_DESCRIPTION_EC, method);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn first_message_waits_for_sender_key_and_survives_link_close() {
        let alice = Identity::new(&mut OsRng);
        let bob = Identity::new(&mut OsRng);
        let source = delivery_hash_of(alice.hash());
        let own = delivery_hash_of(bob.hash());
        let dir = tempfile::tempdir().unwrap();
        let mut r = LxmRouter::new(
            bob,
            RouterConfig {
                storagepath: dir.path().to_owned(),
                ..Default::default()
            },
        );
        r.delivery_dest_hash = Some(own);
        let link = LinkId([3; 16]);
        r.link_destinations.insert(link.0, own);
        let (tx, delivered) = mpsc::channel();
        r.set_delivery_callback(Box::new(move |d| {
            tx.send((d.content.clone(), d.signature_valid)).unwrap();
        }));
        let packet = message::pack(
            &own,
            &source,
            now_timestamp(),
            b"",
            b"hello",
            vec![],
            None,
            |data| alice.sign(data).map_err(|_| message::Error::SignError),
        )
        .unwrap();
        let router = Arc::new(Mutex::new(r));
        let mut inbox = Inbox::default();
        let mut lx = LxmfCallbacks::new(router.clone());
        let (tx, rx) = mpsc::channel();
        drop(tx);
        for _ in 0..2 {
            assert!(inbox
                .receive(&router, Some(link), true, packet.packed.clone())
                .is_none());
        }
        assert_eq!(inbox.pending.len(), 1);
        assert!(inbox.pending[0].retry);
        inbox.pending[0].received -= RETRY_AFTER;
        assert!(inbox.next(&rx, &router, &mut lx).is_none());
        assert!(!inbox.pending[0].retry);
        assert!(delivered.try_recv().is_err());
        lock(&router).link_destinations.clear();
        lock(&router)
            .identity_cache
            .insert(source, alice.get_public_key().unwrap());
        assert!(inbox.next(&rx, &router, &mut lx).is_none());
        assert!(inbox.pending.is_empty());
        assert_eq!(
            delivered.try_recv().unwrap(),
            (b"hello".to_vec(), Some(true))
        );
        assert!(delivered.try_recv().is_err());
    }
}
