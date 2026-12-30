//! Advertise Kubo's existing WebRTC Direct listener. Kubo filters browser
//! transports from _p2p._udp. Never expose the RPC, gateway, file list or keys.
use super::{
    is_plausible_cid, read_secret, repo_peer_id, shares, IpfsManager, IpfsPaths, IpfsStatus,
};
use mdns_sd::{IfKind, ServiceDaemon, ServiceInfo};
use serde::Serialize;
use serde_json::Value;
use std::{
    net::{IpAddr, Ipv4Addr},
    sync::{Arc, Mutex, Weak},
    time::Duration,
};
use tauri::{AppHandle, Manager, State};

const SERVICE: &str = "_bst-ipfs._udp.local.";

#[derive(Clone, Debug, Eq, PartialEq, Ord, PartialOrd)]
struct Endpoint {
    ip: Ipv4Addr,
    port: u16,
    cert: String,
    peer: String,
}

fn endpoint(addr: &str, peer: &str) -> Option<Endpoint> {
    let parts: Vec<_> = addr.split('/').collect();
    let ["", "ip4", host, "udp", port, "webrtc-direct", "certhash", cert, "p2p", id] =
        parts.as_slice()
    else {
        return None;
    };
    let ip = host.parse::<Ipv4Addr>().ok()?;
    let port = port.parse::<u16>().ok()?;
    if !ip.is_private()
        || port < 1024
        || *id != peer
        || !(32..=64).contains(&id.len())
        || !id.bytes().all(|b| b.is_ascii_alphanumeric())
        || !cert.starts_with("uEi")
        || cert.len() != 47
        || !cert
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
    {
        return None;
    }
    Some(Endpoint {
        ip,
        port,
        cert: cert.to_string(),
        peer: peer.to_owned(),
    })
}

struct Advertisement {
    daemon: ServiceDaemon,
    endpoints: Vec<Endpoint>,
    names: Vec<String>,
}

impl Drop for Advertisement {
    fn drop(&mut self) {
        for name in &self.names {
            let _ = self.daemon.unregister(name);
        }
        let _ = self.daemon.shutdown();
    }
}

impl Advertisement {
    fn start(endpoints: Vec<Endpoint>) -> Result<Self, mdns_sd::Error> {
        let mut ad = Self {
            daemon: ServiceDaemon::new()?,
            endpoints,
            names: vec![],
        };
        ad.daemon.disable_interface(IfKind::All)?;
        for e in &ad.endpoints {
            let ip = IpAddr::V4(e.ip);
            ad.daemon.enable_interface(ip)?;
            let instance = format!("bst-{}", super::crypto::random_hex(8));
            let props = [("id", e.peer.as_str()), ("cert", e.cert.as_str())];
            let mut info = ServiceInfo::new(
                SERVICE,
                &instance,
                &format!("{instance}.local."),
                ip,
                e.port,
                &props[..],
            )?;
            info.set_interfaces(vec![IfKind::Addr(ip)]);
            ad.names.push(info.get_fullname().to_string());
            ad.daemon.register(info)?;
        }
        Ok(ad)
    }
}

const DAG_STAT: &str = "dag/stat?offline=true&progress=false";

async fn rpc(paths: &IpfsPaths, port: u16, method: &str, arg: Option<&str>) -> Option<Value> {
    let client = reqwest::Client::builder()
        .no_proxy()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(if method == DAG_STAT { 30 } else { 4 }))
        .build()
        .ok()?;
    let mut req = client.post(format!("http://127.0.0.1:{port}/api/v0/{method}"));
    if let Some(s) = read_secret(paths) {
        req = req.bearer_auth(s);
    }
    if let Some(cid) = arg {
        req = req.query(&[("arg", cid)]);
    }
    req.send()
        .await
        .ok()?
        .error_for_status()
        .ok()?
        .json()
        .await
        .ok()
}

async fn listeners(paths: &IpfsPaths, port: u16) -> Option<Vec<Endpoint>> {
    let id = rpc(paths, port, "id", None).await?;
    let peer = repo_peer_id(paths)?;
    if id["ID"].as_str()? != peer {
        return None;
    }
    let mut endpoints: Vec<_> = id["Addresses"]
        .as_array()?
        .iter()
        .filter_map(|addr| endpoint(addr.as_str()?, &peer))
        .collect();
    endpoints.sort();
    endpoints.dedup();
    Some(endpoints)
}

#[derive(Default)]
pub(super) struct Lan {
    task: Mutex<Option<tokio::task::JoinHandle<()>>>,
    active: Arc<Mutex<Weak<Advertisement>>>,
}

impl Lan {
    pub(super) fn stop(&self) {
        if let Some(task) = self.task.lock().unwrap().take() {
            task.abort();
        }
    }

    pub(super) fn start(&self, mgr: &IpfsManager, port: u16, route: bastyon_tor::Route) {
        self.stop();
        let paths = mgr.paths.clone();
        let state = mgr.state.clone();
        let active = self.active.clone();
        *self.task.lock().unwrap() = Some(tokio::spawn(async move {
            let mut ad: Option<Arc<Advertisement>> = None;
            // Refresh when Wi-Fi changes or Kubo rotates its DTLS certificate.
            let work = async {
                loop {
                    if state.read().await.status != IpfsStatus::Running {
                        break;
                    }
                    let endpoints = listeners(&paths, port).await.unwrap_or_default();
                    if ad.as_ref().map(|a| &a.endpoints) != Some(&endpoints) {
                        ad = None;
                        if !endpoints.is_empty() {
                            if let Ok(Ok(new)) = route.register(|| Advertisement::start(endpoints))
                            {
                                let new = Arc::new(new);
                                *active.lock().unwrap() = Arc::downgrade(&new);
                                ad = Some(new);
                            }
                        }
                    }
                    tokio::time::sleep(Duration::from_secs(30)).await;
                }
            };
            tokio::select! { biased; _ = route.changed() => {}, _ = work => {} }
        }));
    }
}

#[derive(Serialize)]
pub struct ShareCheck {
    pinned: bool,
    readable: bool,
    lan: bool,
    peers: usize,
}

/// Local evidence only. Neither the file's CID nor a private link goes to
/// third-party probes. A listener cannot prove reachability from a remote peer.
#[tauri::command]
pub async fn ipfs_check_share(
    app: AppHandle,
    mgr: State<'_, IpfsManager>,
    account: String,
    cid: String,
) -> Result<ShareCheck, String> {
    let tor = app.state::<crate::tor::TorManager>();
    let route = tor.route();
    tor.refuse_direct().await?;
    shares::check_account(&account)?;
    if !is_plausible_cid(&cid)
        || !shares::list(&mgr.paths.shares_dir, &account)?
            .iter()
            .any(|f| f.cid == cid)
    {
        return Err("unknown share".into());
    }
    let port = {
        let state = mgr.state.read().await;
        if state.status != IpfsStatus::Running {
            return Err("IPFS offline".into());
        }
        state.api_port
    };
    if port == 0 {
        return Err("IPFS offline".into());
    }
    route
        .run(async {
            // Confirm this is still our daemon before passing it the CID.
            let addresses = listeners(&mgr.paths, port).await.ok_or("IPFS offline")?;
            let (pins, stat, swarm) = tokio::join!(
                rpc(&mgr.paths, port, "pin/ls?type=recursive", Some(&cid)),
                rpc(&mgr.paths, port, DAG_STAT, Some(&cid)),
                rpc(&mgr.paths, port, "swarm/peers", None),
            );
            let peers = swarm.ok_or("IPFS offline")?["Peers"]
                .as_array()
                .map_or(0, Vec::len);
            let lan = mgr
                .lan
                .active
                .lock()
                .unwrap()
                .upgrade()
                .is_some_and(|ad| ad.endpoints == addresses);
            Ok(ShareCheck {
                pinned: pins.is_some_and(|v| v["Keys"][&cid]["Type"] == "recursive"),
                readable: stat.is_some_and(|v| {
                    v["DagStats"][0]["Cid"] == cid && v["UniqueBlocks"].as_u64().unwrap_or(0) > 0
                }),
                lan,
                peers,
            })
        })
        .await
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_private_direct_listeners_of_our_node() {
        let peer = "a".repeat(52);
        let addr = format!(
            "/ip4/192.168.4.8/udp/4001/webrtc-direct/certhash/uEi{}/p2p/{peer}",
            "a".repeat(44)
        );
        assert_eq!(endpoint(&addr, &peer).unwrap().port, 4001);
        for bad in ["127.0.0.1", "8.8.8.8", "169.254.1.1", "0.0.0.0"] {
            assert!(endpoint(&addr.replace("192.168.4.8", bad), &peer).is_none());
        }
        assert!(endpoint(&addr, "wrong").is_none());
        assert!(endpoint(&addr.replace("/udp/", "/tcp/"), &peer).is_none());
        assert!(endpoint(&(addr + "/p2p-circuit"), &peer).is_none());
    }
}
