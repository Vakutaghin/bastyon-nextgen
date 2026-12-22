//! A closed log pipe isn't a process exit. Only publish Ready after a local
//! SOCKS greeting. No destination, DNS query or Bastyon server is involved.
use crate::state::{TorErrorCode, TorStateSnapshot, TorStatus};
use crate::{process, ws, TorManager};
use std::time::Duration;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;
use tokio::time::{sleep, timeout};

async fn local_transport(port: u16, tunnel: Option<u16>) -> bool {
    let check = async {
        let mut socks = TcpStream::connect((std::net::Ipv4Addr::LOCALHOST, port))
            .await
            .ok()?;
        socks.write_all(&[5, 1, 0]).await.ok()?;
        let mut reply = [0; 2];
        socks.read_exact(&mut reply).await.ok()?;
        if reply != [5, 0] {
            return None;
        }
        if let Some(port) = tunnel {
            TcpStream::connect((std::net::Ipv4Addr::LOCALHOST, port))
                .await
                .ok()?;
        }
        Some(())
    };
    matches!(timeout(Duration::from_secs(2), check).await, Ok(Some(())))
}

impl TorManager {
    pub(crate) async fn invalidate_clients(&self) {
        self.wanted.send_modify(|_| {});
        *self.torified.write().await = None;
        ws::close_all(&self.ws_map).await;
    }

    pub(crate) fn monitor_child(&self, generation: u64, pid: u32) {
        let mgr = self.clone();
        tokio::spawn(async move {
            loop {
                sleep(Duration::from_millis(750)).await;
                if !mgr.check_child(generation, pid, false).await {
                    break;
                }
            }
        });
    }

    /// Recheck the local endpoint on foreground and network changes.
    pub async fn checked_status(&self) -> TorStateSnapshot {
        let target = {
            let st = self.state.read().await;
            st.child_pid.map(|pid| (st.generation, pid))
        };
        if let Some((generation, pid)) = target {
            self.check_child(generation, pid, true).await;
        }
        self.status().await
    }

    async fn check_child(&self, generation: u64, pid: u32, refresh: bool) -> bool {
        let (status, port, tunnel) = {
            let st = self.state.read().await;
            if st.generation != generation || st.child_pid != Some(pid) || st.candidate_failed {
                return false;
            }
            (st.status, st.socks_port, st.http_tunnel_port)
        };
        let check = match status {
            TorStatus::Ready => refresh,
            TorStatus::Bootstrapping => self.state.read().await.bootstrap_pct >= 100,
            _ => false,
        };
        // Two tries to avoid restarting a busy process after wake. No locks over IO.
        let healthy =
            !check || local_transport(port, tunnel).await || local_transport(port, tunnel).await;
        let _lock = self.lifecycle.lock().await;
        let mut st = self.state.write().await;
        if st.generation != generation || st.child_pid != Some(pid) || st.candidate_failed {
            return false;
        }
        let exited = {
            let mut child = self.child.lock().expect("tor child mutex poisoned");
            let Some(c) = child.as_mut().filter(|c| c.pid() == pid) else {
                return false;
            };
            if matches!(c.child.try_wait(), Ok(Some(_))) {
                child.take();
                true
            } else {
                false
            }
        };
        if exited {
            if process::mark_exited(&mut st, pid).is_none() {
                st.child_pid = None;
                return false;
            }
        } else if st.status == TorStatus::Failed {
            return false;
        } else if !check || status != st.status || st.bootstrap_pct < 100 {
            return true;
        } else if !healthy {
            st.child_pid = None;
            st.bootstrap_pct = 0;
            if st.keep_going {
                st.candidate_failed = true;
            } else {
                st.status = TorStatus::Failed;
                st.error_code = Some(TorErrorCode::LocalTransport);
                st.message = Some("tor_local_transport".into());
            }
        } else if st.status == TorStatus::Ready {
            return true;
        } else {
            st.status = TorStatus::Ready;
            st.keep_going = false;
            st.stalled = false;
        }
        let ready = st.status == TorStatus::Ready;
        if !ready {
            self.invalidate_clients().await;
        }
        drop(st);
        self.emit_state().await;
        if !exited && !healthy {
            self.kill_child();
        }
        ready
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::state::TorPaths;
    use crate::testing;
    use tokio::net::TcpListener;

    async fn greeting(listener: &TcpListener) -> TcpStream {
        let (mut stream, _) = listener.accept().await.unwrap();
        let mut request = [0; 3];
        stream.read_exact(&mut request).await.unwrap();
        assert_eq!(request, [5, 1, 0]);
        stream.write_all(&[5, 0]).await.unwrap();
        stream
    }

    #[tokio::test]
    async fn local_check_requires_both_socks_and_android_tunnel() {
        let socks = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let tunnel = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = socks.local_addr().unwrap().port();
        let http = tunnel.local_addr().unwrap().port();
        let (healthy, _, _) = tokio::join!(
            local_transport(port, Some(http)),
            greeting(&socks),
            tunnel.accept()
        );
        assert!(healthy);
        // Держим порт занятым без listen: закрытый порт мог получить соседний тест.
        let unavailable = tokio::net::TcpSocket::new_v4().unwrap();
        unavailable.bind("127.0.0.1:0".parse().unwrap()).unwrap();
        let closed = unavailable.local_addr().unwrap().port();
        let (healthy, _) = tokio::join!(local_transport(port, Some(closed)), greeting(&socks));
        assert!(!healthy);
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn one_pipe_closed_and_then_real_exit_clears_pool_and_cancels_route() {
        use std::process::{Command, Stdio};
        let mgr = testing::manager(TorPaths::from_root("test".into()));
        let mut child = process::TorChild {
            child: Command::new("sh")
                .args(["-c", "exec 2>&-; echo 'Bootstrapped 100%'; exec sleep 15"])
                .stdout(Stdio::piped())
                .stderr(Stdio::piped())
                .spawn()
                .unwrap(),
        };
        let logs = child.take_logs();
        let pid = child.pid();
        *mgr.child.lock().unwrap() = Some(child);
        let socks = TcpListener::bind("127.0.0.1:0").await.unwrap();
        {
            let mut st = mgr.state.write().await;
            st.child_pid = Some(pid);
            st.status = TorStatus::Bootstrapping;
            st.socks_port = socks.local_addr().unwrap().port();
        }
        logs.start(mgr.emitter(), mgr.state.clone());
        timeout(Duration::from_secs(3), async {
            while mgr.status().await.bootstrap_pct != 100 {
                sleep(Duration::from_millis(10)).await;
            }
        })
        .await
        .unwrap();
        assert_eq!(mgr.status().await.status, TorStatus::Bootstrapping);
        let (ready, _) = timeout(Duration::from_secs(3), async {
            tokio::join!(mgr.checked_status(), greeting(&socks))
        })
        .await
        .unwrap();
        assert_eq!(ready.status, TorStatus::Ready);
        let old = mgr.route();
        mgr.pick_client(false).await.unwrap();
        mgr.pick_client(true).await.unwrap();
        mgr.child
            .lock()
            .unwrap()
            .as_mut()
            .unwrap()
            .child
            .kill()
            .unwrap();
        mgr.monitor_child(0, pid);
        timeout(Duration::from_secs(3), old.changed())
            .await
            .unwrap();
        let failed = mgr.status().await;
        assert_eq!(failed.error_code, Some(TorErrorCode::ProcessExited));
        assert!(mgr.torified.read().await.is_none());
        assert!(mgr.refuse_direct().await.is_err());
    }

    #[tokio::test]
    async fn both_clients_use_new_listener_after_port_or_generation_change() {
        let mgr = testing::manager(TorPaths::from_root("test".into()));
        for n in 0..2 {
            let proxy = TcpListener::bind("127.0.0.1:0").await.unwrap();
            let port = proxy.local_addr().unwrap().port();
            {
                let mut st = mgr.state.write().await;
                st.status = TorStatus::Ready;
                st.socks_port = port;
            }
            for manual in [true, false] {
                let client = mgr.pick_client(manual).await.unwrap();
                let server = async {
                    let mut s = greeting(&proxy).await;
                    let mut connect = [0; 5];
                    s.read_exact(&mut connect).await.unwrap();
                    assert_eq!(&connect[..4], &[5, 1, 0, 3]);
                    let mut target = vec![0; connect[4] as usize + 2];
                    s.read_exact(&mut target).await.unwrap();
                    assert_eq!(&target[..target.len() - 2], b"service.test");
                    s.write_all(&[5, 0, 0, 1, 127, 0, 0, 1, 0, 80])
                        .await
                        .unwrap();
                    let mut buf = [0; 512];
                    s.read(&mut buf).await.unwrap();
                    s.write_all(
                        b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\nok",
                    )
                    .await
                    .unwrap();
                };
                timeout(Duration::from_secs(3), async {
                    let (resp, _) = tokio::join!(client.get("http://service.test/").send(), server);
                    assert_eq!(resp.unwrap().text().await.unwrap(), "ok");
                })
                .await
                .unwrap();
            }
            mgr.state.write().await.generation = n + 1;
            mgr.pick_client(false).await.unwrap();
            assert_eq!(
                mgr.torified.read().await.as_ref().unwrap().generation,
                n + 1
            );
        }
        mgr.state.write().await.status = TorStatus::Failed;
        assert!(mgr.prepare(0).await.is_ok());
        assert!(mgr.torified.read().await.is_none());
    }
}
