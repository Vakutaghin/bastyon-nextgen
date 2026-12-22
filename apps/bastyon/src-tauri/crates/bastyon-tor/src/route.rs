use crate::TorManager;
use std::future::Future;
use tokio::sync::watch;

/// Подписываемся до выбора клиента. Даже on -> off -> on отменяет старую работу.
#[derive(Clone)]
pub struct Route(watch::Receiver<Option<bool>>);

impl TorManager {
    pub fn route(&self) -> Route {
        Route(self.wanted.subscribe())
    }
}

impl Route {
    pub async fn changed(&self) {
        let _ = self.0.clone().changed().await;
    }

    pub async fn run<T>(&self, work: impl Future<Output = Result<T, String>>) -> Result<T, String> {
        tokio::select! {
            biased;
            _ = self.changed() => Err("tor_route_changed".into()),
            result = work => result,
        }
    }

    /// Не отпускать блокировку между проверкой и регистрацией сокета/процесса.
    pub fn register<T>(&self, action: impl FnOnce() -> T) -> Result<T, String> {
        let route = self.0.borrow();
        if route.has_changed() {
            return Err("tor_route_changed".into());
        }
        Ok(action())
    }
}

#[cfg(test)]
mod tests {
    use crate::{state::TorPaths, testing};
    #[tokio::test]
    async fn round_trip_cancels_pending_and_late_registration() {
        let mgr = testing::manager(TorPaths::from_root("test".into()));
        mgr.confirm_route(false);
        let old = mgr.route();
        let pending = old.run(std::future::pending::<Result<(), String>>());
        tokio::pin!(pending);
        assert!(futures_util::poll!(&mut pending).is_pending());
        mgr.confirm_route(true);
        mgr.stop(false).await;
        assert!(pending.await.is_err());
        assert!(old.register::<()>(|| panic!("late socket")).is_err());
        assert!(old.run::<()>(async { panic!("late attempt") }).await.is_err());
        assert!(mgr.route().register(|| ()).is_ok());
    }
}
