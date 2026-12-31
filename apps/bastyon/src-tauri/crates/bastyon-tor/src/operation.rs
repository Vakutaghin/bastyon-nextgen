//! Prepare перед отправкой. Если cancel опередил fetch/connect в очереди JNI,
//! отсутствующий id означает отказ. Списка отмененных id нет.
use crate::{ws, Route, TorManager};
use std::{
    collections::HashMap,
    future::Future,
    sync::{Arc, Mutex},
    time::Duration,
};
use tokio::{sync::watch, time::Instant};

const IDLE: Duration = Duration::from_secs(60);
const MAX_JOBS: usize = 128;
const CANCELLED: &str = "tor_cancelled";

pub(crate) type Jobs = Arc<Mutex<HashMap<String, Slot>>>;

pub(crate) enum Data {
    Prepared,
    Upload(tokio::fs::File, u64),
    Download(Box<crate::transport::Download>),
}

pub(crate) struct Slot {
    route: Route,
    // None во время команды. Между командами окно может исчезнуть.
    expiry: watch::Sender<Option<Instant>>,
    data: Option<Data>,
}

pub(crate) struct Operation<'a> {
    jobs: &'a Jobs,
    id: &'a str,
    pub route: Route,
    life: watch::Receiver<Option<Instant>>,
    parked: bool,
}

impl TorManager {
    pub fn prepare_operation(&self, id: String) -> Result<(), String> {
        ws::validate_id(&id).map_err(crate::err_string)?;
        let route = self.route();
        let (expiry, mut life) = watch::channel(Some(Instant::now() + IDLE));
        {
            let mut jobs = self.jobs.lock().unwrap();
            if jobs.len() >= MAX_JOBS || jobs.contains_key(&id) || self.ws_map.contains_key(&id) {
                return Err("tor_busy".into());
            }
            jobs.insert(
                id.clone(),
                Slot {
                    route: route.clone(),
                    expiry,
                    data: Some(Data::Prepared),
                },
            );
        }
        let weak = Arc::downgrade(&self.jobs);
        tokio::spawn(async move {
            loop {
                let deadline = *life.borrow_and_update();
                tokio::select! {
                    _ = route.changed() => (),
                    _ = async {
                        match deadline {
                            Some(at) => tokio::time::sleep_until(at).await,
                            None => std::future::pending().await,
                        }
                    } => (),
                    changed = life.changed() => {
                        if changed.is_err() { return; }
                        continue;
                    }
                }
                let Some(map) = weak.upgrade() else { return };
                let mut jobs = map.lock().unwrap();
                // Повторно проверить под блокировкой после пробуждения таймера.
                match life.has_changed() {
                    Ok(false) => {
                        jobs.remove(&id);
                    }
                    Ok(true) => continue,
                    Err(_) => (),
                }
                return;
            }
        });
        Ok(())
    }

    /// Bind a native node call to its prepared route and cancellation token.
    pub async fn run_prepared<T>(
        &self, id: &str, work: impl Future<Output = Result<T, String>>,
    ) -> Result<T, String> {
        let (job, data) = self.take(id)?;
        if !matches!(data, Data::Prepared) {
            return Err("tor_bad_operation".into());
        }
        job.run(work).await
    }

    pub fn cancel(&self, id: &str) {
        self.jobs.lock().unwrap().remove(id);
    }

    pub(crate) fn take<'a>(&'a self, id: &'a str) -> Result<(Operation<'a>, Data), String> {
        let mut jobs = self.jobs.lock().unwrap();
        let slot = jobs.get_mut(id).ok_or(CANCELLED)?;
        let data = slot.data.take().ok_or("tor_busy")?;
        slot.expiry.send_replace(None);
        Ok((
            Operation {
                jobs: &self.jobs,
                id,
                route: slot.route.clone(),
                life: slot.expiry.subscribe(),
                parked: false,
            },
            data,
        ))
    }
}

impl Operation<'_> {
    pub async fn run<T>(&self, work: impl Future<Output = Result<T, String>>) -> Result<T, String> {
        let mut life = self.life.clone();
        tokio::select! {
            biased;
            _ = life.changed() => Err(CANCELLED.into()),
            result = self.route.run(work) => result,
        }
    }

    // И отмена, и смена маршрута синхронизированы с регистрацией WS.
    pub fn register<T>(&self, f: impl FnOnce() -> T) -> Result<T, String> {
        let _jobs = self.jobs.lock().unwrap();
        self.life.has_changed().map_err(|_| CANCELLED)?;
        self.route.register(f)
    }

    pub fn park(mut self, data: Data) -> Result<(), String> {
        let mut jobs = self.jobs.lock().unwrap();
        self.life.has_changed().map_err(|_| CANCELLED)?;
        let slot = jobs.get_mut(self.id).ok_or(CANCELLED)?;
        slot.data = Some(data);
        slot.expiry.send_replace(Some(Instant::now() + IDLE));
        self.parked = true;
        Ok(())
    }
}

impl Drop for Operation<'_> {
    fn drop(&mut self) {
        if !self.parked {
            let mut jobs = self.jobs.lock().unwrap();
            // У новой операции с тем же именем другой канал.
            if self.life.has_changed().is_ok() {
                jobs.remove(self.id);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        state::{TorPaths, TorStatus},
        testing,
    };

    fn manager() -> TorManager {
        testing::manager(TorPaths::from_root("test".into()))
    }

    #[tokio::test]
    async fn cancel_before_during_and_after_dispatch() {
        let mgr = manager();
        for _ in 0..100 {
            mgr.prepare_operation("test".into()).unwrap();
            mgr.cancel("test");
            assert!(mgr.take("test").is_err());
            mgr.prepare_operation("test".into()).unwrap();
            let (op, _) = mgr.take("test").unwrap();
            let wait = op.run(std::future::pending::<Result<(), String>>());
            tokio::pin!(wait);
            assert!(futures_util::poll!(&mut wait).is_pending());
            mgr.cancel("test");
            assert_eq!(wait.await.unwrap_err(), CANCELLED);
            assert!(op.register(|| panic!("late registration")).is_err());
            mgr.cancel("test");
        }
        assert!(mgr.jobs.lock().unwrap().is_empty());
    }

    #[tokio::test(start_paused = true)]
    async fn abandoned_file_expires_and_route_change_releases_parked_job() {
        let root = tempfile::tempdir().unwrap();
        let mgr = testing::manager(TorPaths::from_root(root.path().to_owned()));
        mgr.prepare_operation("file".into()).unwrap();
        mgr.write_chunk("file", "YWJj".into()).await.unwrap();
        tokio::time::advance(IDLE + Duration::from_secs(1)).await;
        tokio::task::yield_now().await;
        assert!(mgr.take("file").is_err());
        assert_eq!(std::fs::read_dir(root.path()).unwrap().count(), 0);
        mgr.prepare_operation("test".into()).unwrap();
        mgr.confirm_route(true);
        tokio::task::yield_now().await;
        assert!(mgr.jobs.lock().unwrap().is_empty());
    }

    #[tokio::test(start_paused = true)]
    async fn stalled_socks_handshake_has_one_deadline_and_no_late_socket() {
        let server = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let mgr = manager();
        mgr.state.write().await.socks_port = server.local_addr().unwrap().port();
        mgr.state.write().await.status = TorStatus::Ready;
        mgr.prepare_operation("ws".into()).unwrap();
        let connect = mgr.ws_connect("ws".into(), "wss://service.test".into());
        tokio::pin!(connect);
        assert!(futures_util::poll!(&mut connect).is_pending());
        tokio::time::advance(Duration::from_secs(36)).await;
        assert_eq!(connect.await.unwrap_err(), "tor_ws_timeout");
        assert!(mgr.jobs.lock().unwrap().is_empty());
        assert!(mgr.ws_map.is_empty());
    }
}
