//! Скачивание файла, размер и SHA-256 которого закреплены в приложении:
//! модели голосового ввода, модуль сжатия видео. Качается в `<файл>.part` и
//! переименовывается только после проверки — подменённого или обрезанного
//! файла на диске не остаётся.

use futures_util::StreamExt;
use sha2::{Digest, Sha256};
use std::path::Path;
use std::time::Duration;
use tokio::io::AsyncWriteExt;
use tokio::sync::watch;

use crate::tor::state::TorStatus;
use crate::tor::TorManager;

/// Что ждём от файла.
pub struct Pinned<'a> {
    /// Имя — для сообщений об ошибке.
    pub name: &'a str,
    pub sha256: &'a str,
    pub size: u64,
}

#[derive(Debug, thiserror::Error)]
pub enum FetchError {
    #[error("cancelled")]
    Cancelled,
    #[error("download_failed: {0}")]
    Http(String),
    #[error("download_failed: {0}")]
    Io(#[from] std::io::Error),
    #[error("hash_mismatch: {0}")]
    HashMismatch(String),
    #[error("size_mismatch: {0}")]
    SizeMismatch(String),
}

/// Пауза без единого байта, после которой скачивание считается оборванным.
const STALL_TIMEOUT: Duration = Duration::from_secs(60);

/// Таймер только откладывает работу. Выбор прямого маршрута он не подтверждает.
pub async fn wait_for_background(tor: &TorManager, delay: Duration) {
    tokio::time::sleep(delay).await;
    tor.wait_for_route().await;
}

/// Клиент для скачивания: под Tor — только через Tor (fail-closed, как у
/// остальных запросов приложения), без Tor — напрямую.
pub async fn download_client(tor: &TorManager) -> Result<DownloadClient, String> {
    let route = tor.route();
    let st = tor.state.read().await;
    let builder = reqwest::Client::builder()
        .user_agent("Bastyon/1.0")
        .connect_timeout(Duration::from_secs(30));
    let builder = match st.status {
        // `Off` до ответа окна и при перезапуске с мостами не разрешает прямой путь.
        TorStatus::Off if !tor.direct_selected() => {
            return Err(format!("{}: status=Off", crate::tor::TOR_NOT_READY))
        }
        TorStatus::Off => builder,
        TorStatus::Ready => builder.proxy(
            reqwest::Proxy::all(format!("socks5h://127.0.0.1:{}", st.socks_port))
                .map_err(|e| format!("download_failed: {e}"))?,
        ),
        other => return Err(format!("{}: status={other:?}", crate::tor::TOR_NOT_READY)),
    };
    let http = builder.build().map_err(|e| format!("download_failed: {e}"))?;
    Ok(DownloadClient { route, http })
}

pub struct DownloadClient {
    pub route: bastyon_tor::Route,
    pub http: reqwest::Client,
}

/// Скачать `url` в `dest` с проверкой размера и SHA-256. `on_progress`
/// получает (скачано, всего) по мере прихода данных.
pub async fn fetch_pinned(
    client: &reqwest::Client,
    url: &str,
    pin: &Pinned<'_>,
    dest: &Path,
    cancel: &mut watch::Receiver<bool>,
    mut on_progress: impl FnMut(u64, u64),
) -> Result<(), FetchError> {
    if let Some(dir) = dest.parent() {
        tokio::fs::create_dir_all(dir).await?;
    }
    let part = dest.with_extension("part");
    let result = fetch_to(client, url, pin, &part, cancel, &mut on_progress).await;
    match result {
        Ok(()) => {
            tokio::fs::rename(&part, dest).await?;
            Ok(())
        }
        Err(e) => {
            let _ = tokio::fs::remove_file(&part).await;
            Err(e)
        }
    }
}

async fn fetch_to(
    client: &reqwest::Client,
    url: &str,
    pin: &Pinned<'_>,
    part: &Path,
    cancel: &mut watch::Receiver<bool>,
    on_progress: &mut impl FnMut(u64, u64),
) -> Result<(), FetchError> {
    // Отмена должна срабатывать и до первого заголовка ответа.
    let response = tokio::select! {
        biased;
        _ = cancel.wait_for(|flag| *flag) => return Err(FetchError::Cancelled),
        result = tokio::time::timeout(STALL_TIMEOUT, client.get(url).send()) => {
            result.map_err(|_| FetchError::Http("stalled".into()))?
                .and_then(|r| r.error_for_status())
                .map_err(|e| FetchError::Http(e.to_string()))?
        }
    };
    let mut file = tokio::fs::File::create(part).await?;
    let mut hasher = Sha256::new();
    let mut received: u64 = 0;
    let mut stream = response.bytes_stream();
    on_progress(0, pin.size);
    loop {
        let next = tokio::select! {
            biased;
            _ = cancel.wait_for(|flag| *flag) => return Err(FetchError::Cancelled),
            chunk = tokio::time::timeout(STALL_TIMEOUT, stream.next()) => chunk,
        };
        let chunk = match next {
            Err(_) => return Err(FetchError::Http("stalled".into())),
            Ok(None) => break,
            Ok(Some(Err(e))) => return Err(FetchError::Http(e.to_string())),
            Ok(Some(Ok(chunk))) => chunk,
        };
        received += chunk.len() as u64;
        if received > pin.size {
            return Err(FetchError::SizeMismatch(pin.name.into()));
        }
        hasher.update(&chunk);
        file.write_all(&chunk).await?;
        on_progress(received, pin.size);
    }
    file.flush().await?;
    drop(file);
    if received != pin.size {
        return Err(FetchError::SizeMismatch(pin.name.into()));
    }
    let actual = hex::encode(hasher.finalize());
    if actual != pin.sha256 {
        return Err(FetchError::HashMismatch(pin.name.into()));
    }
    Ok(())
}

#[cfg(test)]
mod route_tests {
    use super::*;
    use crate::tor::{state::TorPaths, BundleError, Host};
    use futures_util::future::BoxFuture;
    use std::sync::{atomic::AtomicBool, Arc};

    struct NoInstall;

    impl Host for NoInstall {
        fn ensure_bundle<'a>(
            &'a self,
            _: &'a TorPaths,
            _: &'a AtomicBool,
        ) -> BoxFuture<'a, Result<(), BundleError>> {
            panic!("route checks must not install Tor");
        }
    }

    #[tokio::test(start_paused = true)]
    async fn delayed_or_missing_window_keeps_all_five_jobs_waiting() {
        for seconds in [10, 130] {
            let tor = TorManager::new(
                TorPaths::from_root(std::env::temp_dir().join("tor-test")),
                Arc::new(|_, _| {}),
                Arc::new(NoInstall),
            );
            let mut tasks = Vec::new();
            for delay in [5, 60, 90, 90, 120] {
                let mgr = tor.clone();
                tasks.push(tokio::spawn(async move {
                    wait_for_background(&mgr, Duration::from_secs(delay)).await;
                    download_client(&mgr).await.is_ok()
                }));
            }
            tokio::task::yield_now().await;
            tokio::time::advance(Duration::from_secs(seconds)).await;
            tokio::task::yield_now().await;
            assert!(tasks.iter().all(|job| !job.is_finished()));
            let enabled = seconds == 130;
            tor.confirm_route(enabled);
            tor.confirm_route(enabled);
            for job in tasks {
                assert_eq!(job.await.unwrap(), !enabled);
            }
        }
    }

    #[tokio::test]
    async fn an_existing_download_cannot_start_another_chunk_even_after_disable() {
        let tor = TorManager::new(
            TorPaths::from_root("test".into()),
            Arc::new(|_, _| {}),
            Arc::new(NoInstall),
        );
        tor.confirm_route(false);
        let old = download_client(&tor).await.unwrap();
        let mut chunks = 0;
        let request = old.route.run(async {
            chunks += 1;
            tokio::task::yield_now().await;
            chunks += 1;
            Ok(())
        });
        let mut request = Box::pin(request);
        assert!(futures_util::poll!(&mut request).is_pending());
        tor.confirm_route(true);
        tor.stop(false).await;
        assert_eq!(request.await.unwrap_err(), "tor_route_changed");
        assert_eq!(chunks, 1);
        assert!(download_client(&tor).await.is_ok());
    }

    #[tokio::test]
    async fn restored_jobs_cannot_get_a_direct_client_before_confirmation() {
        let tor = TorManager::new(
            TorPaths::from_root(std::env::temp_dir().join("tor-test")),
            Arc::new(|_, _| {}),
            Arc::new(NoInstall),
        );
        assert!(download_client(&tor).await.is_err());
        tor.confirm_route(true);
        tor.wait_for_route().await;
        assert!(download_client(&tor).await.is_err());
        tor.state.write().await.status = TorStatus::Ready;
        assert!(download_client(&tor).await.is_ok());
        tor.stop(true).await;
        assert!(download_client(&tor).await.is_err());
        tor.stop(false).await;
        assert!(download_client(&tor).await.is_ok());
    }
}
