use super::*;

// A refusal is possible on list, fetch and purge. Keep receipts on a failed purge.
fn delivery_reply(bytes: &[u8]) -> Result<Value, String> {
    match msgpack::unpack_exact(bytes).map_err(|_| err("rns_bad_response"))? {
        Value::UInt(code) => Err(format!("rns_sync_refused: {code}")),
        value => Ok(value),
    }
}

impl Ctx {
    fn get_request(
        &self,
        link: [u8; 16],
        wants: Option<&[[u8; 32]]>,
        haves: Option<&[[u8; 32]]>,
        timeout: Duration,
    ) -> Result<Value, String> {
        let list = |ids: Option<&[[u8; 32]]>| match ids {
            Some(ids) => Value::Array(ids.iter().map(|id| Value::Bin(id.to_vec())).collect()),
            None => Value::Nil,
        };
        let limit_kb = self.router().config.delivery_limit;
        let mut request = vec![list(wants), list(haves)];
        if wants.is_some() {
            request.push(Value::Float(limit_kb));
        }
        self.request(link, MESSAGE_GET_PATH, &Value::Array(request))?;
        match self.hub.wait_response(link, timeout) {
            Some(Ok(bytes)) => delivery_reply(&bytes),
            Some(Err(reason)) => Err(err(reason)),
            None => Err(err("rns_timeout")),
        }
    }

    fn run_sync(&self, pn: [u8; 16], request: u32) -> Result<u32, String> {
        self.hub.emit(RnsEvent::Sync {
            request,
            reason: None,
            state: "requesting".into(),
            received: 0,
        });
        let link = self.open_link(pn, LINK_TIMEOUT)?;
        let result = (|| {
            let prv = self
                .identity
                .get_private_key()
                .ok_or_else(|| err("rns_error: identity"))?;
            self.node()?
                .identify_on_link(link, prv)
                .map_err(not_running)?;
            let ids: Vec<[u8; 32]> = match self.get_request(link, None, None, SYNC_LIST_TIMEOUT)? {
                Value::Array(items) => items
                    .iter()
                    .filter_map(|v| v.as_bin().and_then(|b| b.try_into().ok()))
                    .collect(),
                Value::Nil => Vec::new(),
                _ => return Err(err("rns_bad_response")),
            };
            let (haves, wants): (Vec<[u8; 32]>, Vec<[u8; 32]>) = {
                let stored = lock(&self.hub.stored);
                ids.into_iter().partition(|id| stored.contains(id))
            };
            let mut received = 0u32;
            let purge = haves;
            if !wants.is_empty() {
                self.hub.emit(RnsEvent::Sync {
                    request,
                    reason: None,
                    state: "receiving".into(),
                    received: 0,
                });
            }
            for chunk in wants.chunks(IDS_PER_REQUEST) {
                let messages =
                    match self.get_request(link, Some(chunk), Some(&[]), SYNC_GET_TIMEOUT)? {
                        Value::Array(items) => items,
                        _ => Vec::new(),
                    };
                for m in &messages {
                    if let Some(data) = m.as_bin() {
                        if self.open_sealed(data, DeliveryMethod::Propagated) == Sealed::Delivered {
                            received += 1;
                        }
                    }
                }
                self.hub.emit(RnsEvent::Sync {
                    request,
                    reason: None,
                    state: "receiving".into(),
                    received,
                });
            }
            // Only receipts confirmed by the app before this sync are safe to purge.
            for chunk in purge.chunks(IDS_PER_REQUEST) {
                self.get_request(link, None, Some(chunk), Duration::from_secs(15))?;
                let mut stored = lock(&self.hub.stored);
                for id in chunk {
                    stored.remove(id);
                }
            }
            Ok(received)
        })();
        self.close_link(link);
        result
    }
}

impl Runtime {
    pub fn stored(&self, receipt: [u8; 32]) {
        lock(&self.ctx.hub.stored).insert(receipt);
    }

    pub fn set_propagation_node(&self, node_hash: Option<[u8; 16]>) -> Result<(), String> {
        self.ctx.router().outbound_propagation_node = node_hash;
        if let Some(pn) = node_hash {
            let _ = self.node.request_path(&DestHash(pn));
        }
        Ok(())
    }

    /// Забрать сообщения с узла доставки (в фоне; ход — событиями `sync`).
    pub fn sync(&self, request: u32) -> Result<(), String> {
        let pn = self
            .ctx
            .router()
            .outbound_propagation_node
            .ok_or_else(|| err("rns_no_propagation_node"))?;
        if self.ctx.sync_busy.swap(true, Ordering::SeqCst) {
            return Err(err("rns_busy"));
        }
        let ctx = self.ctx.clone();
        thread::spawn(move || {
            let result = ctx.run_sync(pn, request);
            ctx.sync_busy.store(false, Ordering::SeqCst);
            let (state, received, reason) = match result {
                Ok(n) => ("done", n, None),
                Err(e) => {
                    log::warn!("rns: sync failed: {e}");
                    (
                        "failed",
                        0,
                        e.starts_with("rns_sync_refused:")
                            .then_some("rns_sync_refused"),
                    )
                }
            };
            ctx.hub.emit(RnsEvent::Sync {
                request,
                state: state.into(),
                reason,
                received,
            });
        });
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn refusal_is_not_a_successful_purge() {
        assert_eq!(delivery_reply(&[0x01]).unwrap_err(), "rns_sync_refused: 1");
        assert!(matches!(delivery_reply(&[0x90]), Ok(Value::Array(_))));
        assert_eq!(delivery_reply(&[]).unwrap_err(), "rns_bad_response");
    }
}
