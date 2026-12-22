//! Tor приложения: одна логика для компьютера и Android. Отличия платформ —
//! в [`Host`] (откуда берутся файлы tor, что сделать до и после запуска) и
//! в [`Emitter`] (как события доходят до интерфейса). Команды Tauri
//! (src-tauri/src/tor) и JNI (bastyon-tor-jni) — тонкие обёртки над
//! методами [`TorManager`] с теми же именами и JSON.

pub mod bridges;
pub mod config;
pub mod connect;
pub mod moat;
pub mod process;
mod monitor;
pub mod pt_config;
pub mod state;
mod route;
pub use route::Route;
pub mod ws;
mod operation;
mod transport;
pub use transport::TorChunk;

use crate::process::TorChild;
use crate::pt_config::PtConfig;
use crate::state::{BridgeKind, SharedTorState, TorPaths, TorState, TorStateSnapshot, TorStatus};
use crate::ws::{SharedWsMap, WsOutgoing};
use dashmap::DashMap;
use futures_util::future::BoxFuture;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::ops::Deref;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex as StdMutex};
use std::time::Duration;
use tokio::sync::RwLock;

/// Ошибка `tor_fetch`/`tor_ws_connect`, когда Tor включён, но ещё не готов.
/// JS сверяет по этому префиксу и не уходит на прямое соединение (V20 fail-closed).
pub const TOR_NOT_READY: &str = "tor_not_ready";

/// Отказ прямому соединению при включённом Tor (`TorManager::refuse_direct`).
pub const TOR_ENABLED: &str = "tor_enabled";

/// Событие для интерфейса: имя (`tor:state`, `tor:ws:<id>:message`…) и JSON.
pub type Emitter = Arc<dyn Fn(&str, serde_json::Value) + Send + Sync>;

/// Файлы tor не готовы.
#[derive(Debug)]
pub enum BundleError {
    /// `tor_stop` прервал загрузку.
    Cancelled,
    Failed(String),
}

/// Что у платформ разное.
pub trait Host: Send + Sync + 'static {
    fn ensure_bridges<'a>(&'a self, paths: &'a TorPaths, cancel: &'a AtomicBool)
        -> BoxFuture<'a, Result<(), BundleError>> {
        self.ensure_bundle(paths, cancel)
    }

    /// Файлы tor на месте. Компьютер скачивает закреплённый бандл (`cancel`
    /// прерывает загрузку), в APK они есть всегда.
    fn ensure_bundle<'a>(
        &'a self,
        paths: &'a TorPaths,
        cancel: &'a AtomicBool,
    ) -> BoxFuture<'a, Result<(), BundleError>>;

    /// Открыть ещё и HTTP-туннель Tor (`HTTPTunnelPort`) — для программ,
    /// которые умеют только HTTP-прокси (WebView и HttpURLConnection на
    /// Android). Имя хоста уходит в `CONNECT`, разрешает его Tor.
    fn http_tunnel(&self) -> bool {
        false
    }

    /// Перед запуском: с Tor мимо него ничего не идёт.
    fn before_start(&self) -> BoxFuture<'_, ()> {
        Box::pin(async {})
    }

    /// Надзор за подключением закончил: Tor подключился или сдался.
    fn after_supervise(&self, _mgr: TorManager) -> BoxFuture<'static, ()> {
        Box::pin(async {})
    }
}

/// Торифицированные reqwest-клиенты. Политика редиректов у reqwest per-client,
/// поэтому для `redirect: 'manual'` (fetch-tunnel мини-апп, V25) держим второй.
#[derive(Clone)]
pub struct TorClients {
    generation: u64,
    port: u16,
    pub follow: reqwest::Client,
    pub no_redirect: reqwest::Client,
}

/// Один на приложение; клоны — тот же Tor (надзор живёт в фоновой задаче).
#[derive(Clone)]
pub struct TorManager(Arc<TorInner>);

pub struct TorInner {
    pub state: SharedTorState,
    pub paths: TorPaths,
    /// Held synchronously; never across an `.await` boundary.
    /// Allows shutdown handler to kill the process without a tokio runtime.
    pub child: StdMutex<Option<TorChild>>,
    jobs: operation::Jobs,
    pub ws_map: SharedWsMap,
    pub torified: RwLock<Option<TorClients>>,
    /// `tor_stop` во время установки прерывает загрузку архива (S59).
    install_cancel: StdMutex<Arc<AtomicBool>>,
    /// Поколение запуска: `tor_stop` инкрементирует, и застрявший в `.await`
    /// `tor_start` не воскрешает состояние после остановки (S59).
    lifecycle: tokio::sync::Mutex<()>,
    pub start_gen: AtomicU64,
    /// Установку бандла запускают и `tor_start`, и «Получить мосты»: две
    /// загрузки в один архив давали `SHA256 mismatch` (S59).
    pub install_lock: tokio::sync::Mutex<()>,
    /// None до решения окна. Off сам по себе не разрешает прямой маршрут.
    wanted: tokio::sync::watch::Sender<Option<bool>>,
    emit: Emitter,
    host: Arc<dyn Host>,
}

impl Deref for TorManager {
    type Target = TorInner;
    fn deref(&self) -> &TorInner {
        &self.0
    }
}

// ---------------------------------------------------------------------------
// Запросы и ответы команд (JSON — как у `invoke` на компьютере)
// ---------------------------------------------------------------------------

#[derive(Debug, Deserialize)]
pub struct TorFetchRequest {
    pub id: String,
    pub url: String,
    pub method: String,
    #[serde(default)]
    pub headers: HashMap<String, String>,
    #[serde(default)]
    pub body_b64: Option<String>,
    #[serde(default)]
    pub timeout_ms: Option<u64>,
    /// `redirect: 'manual'` из fetch-init: 3xx возвращается как есть.
    #[serde(default)]
    pub no_redirect: bool,
}

/// Картинка для окна приложения (схема `bastyon-tor` на компьютере).
#[derive(Debug)]
pub struct TorMediaResponse {
    pub status: u16,
    pub content_type: String,
    pub body: Vec<u8>,
}

#[derive(Debug, Serialize)]
pub struct TorFetchResponse {
    pub status: u16,
    pub status_text: String,
    pub headers: Vec<(String, String)>,
    pub body_b64: String,
    pub more: bool,
    pub final_url: String,
    pub used_tor: bool,
}

#[derive(Debug, Deserialize)]
pub struct TorBridgesPayload {
    pub use_bridges: bool,
    pub kind: BridgeKind,
    #[serde(default)]
    pub custom_bridges: Vec<String>,
}

#[derive(Debug, Serialize)]
pub struct TorBridgesResult {
    pub snapshot: TorStateSnapshot,
    /// Строки «Своих мостов», не похожие на мост, — чтобы показать их в меню.
    pub rejected: Vec<String>,
    pub accepted: Vec<String>,
}

#[derive(Debug, Serialize)]
pub struct TorRequestedBridges {
    /// Страна, для которой Moat подобрал мосты (`ru`), если определил.
    pub country: Option<String>,
    pub bridges: Vec<String>,
}

#[derive(Debug, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum WsSendPayload {
    Text { data: String },
    Binary { data_b64: String },
    Ping { data_b64: Option<String> },
    Close { code: Option<u16>, reason: Option<String> },
}

impl From<WsSendPayload> for WsOutgoing {
    fn from(p: WsSendPayload) -> Self {
        match p {
            WsSendPayload::Text { data } => WsOutgoing::Text { data },
            WsSendPayload::Binary { data_b64 } => WsOutgoing::Binary { data_b64 },
            WsSendPayload::Ping { data_b64 } => WsOutgoing::Ping { data_b64 },
            WsSendPayload::Close { code, reason } => WsOutgoing::Close { code, reason },
        }
    }
}

fn err_string<E: std::fmt::Display>(e: E) -> String {
    e.to_string()
}

enum StartAbort {
    /// `tor_stop` пришёл раньше — состояние уже `Off`, ничего не трогаем.
    Cancelled,
    Failed(String),
}

impl From<BundleError> for StartAbort {
    fn from(e: BundleError) -> Self {
        match e {
            BundleError::Cancelled => StartAbort::Cancelled,
            BundleError::Failed(msg) => StartAbort::Failed(msg),
        }
    }
}

impl TorManager {
    pub fn new(paths: TorPaths, emit: Emitter, host: Arc<dyn Host>) -> Self {
        Self(Arc::new(TorInner {
            state: Arc::new(RwLock::new(TorState::default())),
            paths,
            child: StdMutex::new(None),
            jobs: Default::default(),
            ws_map: Arc::new(DashMap::new()),
            torified: RwLock::new(None),
            install_cancel: StdMutex::new(Arc::new(AtomicBool::new(false))),
            lifecycle: tokio::sync::Mutex::new(()),
            start_gen: AtomicU64::new(0),
            install_lock: tokio::sync::Mutex::new(()),
            wanted: tokio::sync::watch::channel(None).0,
            emit,
            host,
        }))
    }

    /// Событие для интерфейса — тем же путём, что `tor:state`.
    pub fn emitter(&self) -> Emitter {
        self.emit.clone()
    }

    /// Повторная инициализация окна не выключает уже выбранный Tor.
    /// Снять запрет после включения может только явный stop(false).
    pub fn confirm_route(&self, enabled: bool) -> bool {
        self.wanted.send_if_modified(|current| {
            let next = Some(enabled || *current == Some(true));
            let changed = *current != next;
            *current = next;
            changed
        });
        !self.direct_selected()
    }

    pub fn direct_selected(&self) -> bool {
        *self.wanted.borrow() == Some(false)
    }

    /// Для фоновых задач. Без окна остаёмся в ожидании даже после всех
    /// таймеров. Выбор сохраняется и для подписавшихся после сигнала.
    pub async fn wait_for_route(&self) {
        let mut rx = self.wanted.subscribe();
        // Владелец Sender жив всё время ожидания.
        let _ = rx.wait_for(Option::is_some).await;
    }

    /// Прямое соединение (ноды напрямую, скачивание модулей, IPFS) — только
    /// когда Tor выключен: не включён человеком и не работает.
    pub async fn refuse_direct(&self) -> Result<(), String> {
        let status = self.state.read().await.status;
        if !self.direct_selected() || status != TorStatus::Off {
            return Err(format!("{TOR_ENABLED}: direct connections are off while Tor is on"));
        }
        Ok(())
    }

    fn build_torified_clients(generation: u64, socks_port: u16) -> reqwest::Result<TorClients> {
        let proxy_url = format!("socks5h://127.0.0.1:{}", socks_port);
        let follow = reqwest::Client::builder()
            .proxy(reqwest::Proxy::all(&proxy_url)?)
            .user_agent("Bastyon/1.0")
            .timeout(Duration::from_secs(120))
            .build()?;
        let no_redirect = reqwest::Client::builder()
            .proxy(reqwest::Proxy::all(&proxy_url)?)
            .user_agent("Bastyon/1.0")
            .timeout(Duration::from_secs(120))
            .redirect(reqwest::redirect::Policy::none())
            .build()?;
        Ok(TorClients { generation, port: socks_port, follow, no_redirect })
    }

    /// Fail-closed (V20): клиент есть только при `Ready`. Прямого fallback нет —
    /// раньше во время бутстрапа запросы с подписью уходили мимо Tor.
    async fn pick_client(&self, no_redirect: bool) -> Result<reqwest::Client, String> {
        let st = self.state.read().await;
        if st.status != TorStatus::Ready {
            return Err(format!("{}: status={:?}", TOR_NOT_READY, st.status));
        }
        // Lock order is always state -> client cache, including invalidation.
        let mut guard = self.torified.write().await;
        if guard.as_ref().is_none_or(|c| c.generation != st.generation || c.port != st.socks_port) {
            *guard = Some(Self::build_torified_clients(st.generation, st.socks_port).map_err(err_string)?);
        }
        let clients = guard.as_ref().expect("torified clients just built");
        Ok(if no_redirect {
            clients.no_redirect.clone()
        } else {
            clients.follow.clone()
        })
    }

    pub async fn emit_state(&self) {
        let snapshot = self.state.read().await.snapshot();
        (self.emit)("tor:state", serde_json::to_value(&snapshot).unwrap_or_default());
    }

    pub async fn status(&self) -> TorStateSnapshot {
        self.state.read().await.snapshot()
    }

    /// Убивает процесс, если он ещё жив (`Failed` с живым `tor` раньше
    /// порождал второго — S59).
    pub fn kill_child(&self) {
        let mut guard = self.child.lock().expect("tor child mutex poisoned");
        if let Some(mut child) = guard.take() {
            let _ = process::kill(&mut child);
        }
    }

    /// Сохраняет выбор мостов; применяется при следующем `tor_start`.
    pub async fn set_bridges(&self, payload: TorBridgesPayload) -> TorBridgesResult {
        let parsed = bridges::parse_lines(&payload.custom_bridges);
        let mut st = self.state.write().await;
        let accepted = parsed.lines();
        if payload.kind != BridgeKind::Custom || !accepted.is_empty() {
            st.use_bridges = payload.kind != BridgeKind::None;
            st.bridge_kind = payload.kind;
            st.custom_bridges = accepted.clone();
        }
        TorBridgesResult {
            snapshot: st.snapshot(),
            accepted,
            rejected: parsed.rejected,
        }
    }

    /// Выбранный в окне маршрут не меняется при задержке команды или отказе Moat.
    pub async fn request_bridges(&self, through_tor: bool, generation: u64) -> Result<TorRequestedBridges, String> {
        let route = self.route();
        route.run(async {
            let _install = self.install_lock.try_lock().map_err(|_| "tor_busy")?;
            let port = {
                let st = self.state.read().await;
                if st.generation != generation || !matches!(
                    (through_tor, st.status),
                    (true, TorStatus::Ready) | (false, TorStatus::Off | TorStatus::Failed)
                ) { return Err("tor_route_changed".into()); }
                st.socks_port
            };
            let settings = if through_tor {
                // Страна от прежней сети может быть устаревшей.
                moat::via_tor(port, moat::timezone_country()).await
                    .map_err(|_| "tor_bridge_request_failed")?
            } else {
                let cancel = self.new_install_token();
                self.host.ensure_bridges(&self.paths, &cancel).await
                    .map_err(|_| "tor_install_failed")?;
                let pt = PtConfig::load(&self.paths.pt_dir);
                let settings = moat::settings_or_defaults(&self.paths, &pt)
                    .await.map_err(|_| "tor_bridge_request_failed")?;
                if settings.bridgedb_lines().is_empty() {
                    moat::circumvention_defaults(&self.paths, &pt).await
                        .map_err(|_| "tor_bridge_request_failed")?
                } else { settings }
            };
            let lines = settings.bridgedb_lines();
            route.register(|| TorRequestedBridges {
                country: settings.country,
                bridges: bridges::parse_lines(&lines).lines(),
            })
        }).await
    }

    // Вызывать под install_lock. Сигнал предыдущей установки никогда не сбрасывается.
    pub fn new_install_token(&self) -> Arc<AtomicBool> {
        let token = Arc::new(AtomicBool::new(false));
        *self.install_cancel.lock().unwrap() = token.clone();
        token
    }

    /// Установка и порты. Дальше подключением занимается `connect::supervise`.
    async fn prepare(&self, gen: u64) -> Result<(), StartAbort> {
        let still_ours = || self.start_gen.load(Ordering::SeqCst) == gen;

        {
            let _install = self.install_lock.lock().await;
            let (route, cancel) = {
                let _lock = self.lifecycle.lock().await;
                if !still_ours() {
                    return Err(StartAbort::Cancelled);
                }
                (self.route(), self.new_install_token())
            };
            tokio::select! {
                biased;
                _ = route.changed() => return Err(StartAbort::Cancelled),
                result = self.host.ensure_bundle(&self.paths, &cancel) => result?,
            }
        }
        if !still_ours() {
            return Err(StartAbort::Cancelled);
        }

        // Pick a free SOCKS/Control port pair so we don't collide with a zombie
        // tor or another app holding the default 9250/9251.
        {
            let ports = pick_free_port_pair();
            let mut st = self.state.write().await;
            if !still_ours() {
                return Err(StartAbort::Cancelled);
            }
            let (sp, cp) = ports.ok_or_else(|| StartAbort::Failed("tor_ports_unavailable".into()))?;
            st.socks_port = sp;
            st.control_port = cp;
            *self.torified.write().await = None;
            if self.host.http_tunnel() {
                st.http_tunnel_port = Some(st.control_port);
            }
            st.status = TorStatus::Starting;
            st.message = Some("Launching tor".into());
        }
        self.emit_state().await;
        Ok(())
    }

    pub async fn start(&self) -> Result<TorStateSnapshot, String> {
        self.start_if_current(None).await
    }

    pub async fn start_if_current(&self, expected: Option<u64>) -> Result<TorStateSnapshot, String> {
        // Резервируем поколение до первого вызова хоста. Stop не ждёт ни
        // before_start, ни сети. Повторный start видит уже занятый запуск.
        let gen = {
            let _lock = self.lifecycle.lock().await;
            let mut st = self.state.write().await;
            if expected.is_some_and(|n| n != st.generation) {
                return Err("tor_cancelled".into());
            }
            self.confirm_route(true);
            if !matches!(st.status, TorStatus::Off | TorStatus::Failed) {
                return Ok(st.snapshot());
            }
            st.generation = self.start_gen.fetch_add(1, Ordering::SeqCst) + 1;
            st.reset_attempt();
            self.invalidate_clients().await;
            st.status = TorStatus::Installing;
            st.message = Some("Preparing Tor".into());
            self.kill_child();
            st.generation
        };
        self.emit_state().await;
        self.host.before_start().await;

        match self.prepare(gen).await {
            Ok(()) => {
                let mgr = self.clone();
                tokio::spawn(async move {
                    connect::supervise(&mgr, gen).await;
                    if mgr.start_gen.load(Ordering::SeqCst) == gen {
                        mgr.host.after_supervise(mgr.clone()).await;
                    }
                });
                Ok(self.status().await)
            }
            Err(StartAbort::Cancelled) => Ok(self.status().await),
            Err(StartAbort::Failed(msg)) => {
                // Раньше ошибка установки оставляла статус `Installing` навсегда.
                {
                    let mut st = self.state.write().await;
                    if self.start_gen.load(Ordering::SeqCst) != gen {
                        return Ok(st.snapshot());
                    }
                    st.status = TorStatus::Failed;
                    st.message = Some(msg.clone());
                    st.child_pid = None;
                    st.keep_going = false;
                }
                self.emit_state().await;
                Err(msg)
            }
        }
    }

    /// `restart` — перезапуск с новыми мостами: Tor остаётся включённым, и
    /// прямые соединения между остановкой и `tor_start` по-прежнему закрыты.
    pub async fn stop(&self, restart: bool) -> TorStateSnapshot {
        // Инвалидируем запуск в полёте и прерываем загрузку архива.
        let _lock = self.lifecycle.lock().await;
        let gen = self.start_gen.fetch_add(1, Ordering::SeqCst) + 1;
        self.install_cancel.lock().unwrap().store(true, Ordering::SeqCst);

        // Сначала отзываем маршрут и поколение, затем завершаем процесс.
        {
            let mut st = self.state.write().await;
            st.generation = gen;
            st.status = TorStatus::Off;
            st.reset_attempt();
            self.invalidate_clients().await;
        }
        self.kill_child();
        if !restart {
            self.wanted.send_replace(Some(false));
        }
        self.emit_state().await;
        self.status().await
    }

    /// GET картинки через Tor целиком в память — для окна приложения, которое
    /// само мимо Tor ходить не должно. Только когда Tor готов (fail-closed) и
    /// только к публичным адресам; больше `max_bytes` — ошибка, а не обрезок.
    pub async fn fetch_media(
        &self,
        url: &str,
        max_bytes: usize,
        timeout: Duration,
    ) -> Result<TorMediaResponse, String> {
        let route = self.route();
        route.run(async {
            if is_private_target(url) {
                return Err(format!("tor media: private/loopback target rejected: {}", url));
            }
            let client = self.pick_client(false).await?;
            let mut resp = client.get(url).timeout(timeout).send().await.map_err(|_| "tor_media_failed")?;
            if resp.content_length().is_some_and(|len| len > max_bytes as u64) {
                return Err(format!("tor media: larger than {} bytes", max_bytes));
            }
            let status = resp.status().as_u16();
            let content_type = resp
                .headers()
                .get(reqwest::header::CONTENT_TYPE)
                .and_then(|v| v.to_str().ok())
                .unwrap_or("")
                .to_string();
            let mut body = Vec::new();
            while let Some(chunk) = resp.chunk().await.map_err(|_| "tor_media_failed")? {
                if body.len() + chunk.len() > max_bytes {
                    return Err(format!("tor media: larger than {} bytes", max_bytes));
                }
                body.extend_from_slice(&chunk);
            }
            Ok(TorMediaResponse {
                status,
                content_type,
                body,
            })
        }).await
    }

    /// `id` генерирует JS и подписывается на события ДО вызова — иначе `open`
    /// и первые сообщения терялись (Tauri не буферизует события, V22).
    pub async fn ws_connect(&self, id: String, url: String) -> Result<(), String> {
        let (op, operation::Data::Prepared) = self.take(&id)? else {
            return Err("tor_bad_operation".into());
        };
        op.run(async {
            if self.state.read().await.status != TorStatus::Ready {
                return Err(TOR_NOT_READY.to_string());
            }
            tokio::time::timeout(Duration::from_secs(35),
                ws::connect(self.emitter(), self.ws_map.clone(), self.state.clone(), id.clone(), url, &op))
                .await.map_err(|_| "tor_ws_timeout")?.map_err(err_string)
        }).await
    }

    pub async fn ws_send(&self, id: &str, payload: WsSendPayload) -> Result<(), String> {
        ws::send(&self.ws_map, id, payload.into())
            .await
            .map_err(err_string)
    }

    pub async fn ws_close(&self, id: &str) -> Result<(), String> {
        self.cancel(id);
        ws::close(&self.ws_map, id).await.map_err(err_string)
    }
}

/// Литеральные loopback/private/link-local адреса и `localhost`/`.local`
/// через Tor не ходят и служат только SSRF-зондом из мини-апп (V25).
pub fn is_private_target(raw: &str) -> bool {
    let Ok(parsed) = url::Url::parse(raw) else {
        return true;
    };
    if parsed.scheme() != "http" && parsed.scheme() != "https" {
        return true;
    }
    match parsed.host() {
        None => true,
        Some(url::Host::Ipv4(ip)) => {
            ip.is_loopback()
                || ip.is_private()
                || ip.is_link_local()
                || ip.is_unspecified()
                || ip.is_broadcast()
        }
        Some(url::Host::Ipv6(ip)) => {
            if let Some(v4) = ip.to_ipv4_mapped() {
                return v4.is_loopback()
                    || v4.is_private()
                    || v4.is_link_local()
                    || v4.is_unspecified();
            }
            let seg0 = ip.segments()[0];
            ip.is_loopback()
                || ip.is_unspecified()
                || (seg0 & 0xfe00) == 0xfc00 // ULA fc00::/7
                || (seg0 & 0xffc0) == 0xfe80 // link-local fe80::/10
        }
        Some(url::Host::Domain(d)) => {
            let d = d.to_ascii_lowercase();
            d == "localhost" || d.ends_with(".localhost") || d.ends_with(".local")
        }
    }
}

/// Probe localhost for an unused (SOCKS, Control) port pair. Tries the
/// preferred 9250/9251 first; falls back to a higher range if those are taken.
pub fn pick_free_port_pair() -> Option<(u16, u16)> {
    use std::net::TcpListener;
    fn try_bind(port: u16) -> bool {
        TcpListener::bind(("127.0.0.1", port)).is_ok()
    }
    if try_bind(9250) && try_bind(9251) {
        return Some((9250, 9251));
    }
    for base in (9300u16..=9900).step_by(2) {
        if try_bind(base) && try_bind(base + 1) {
            return Some((base, base + 1));
        }
    }
    None
}

/// Хост без загрузки и без событий — для проверок.
#[cfg(test)]
pub(crate) mod testing {
    use super::*;

    pub struct BundleOnDisk;

    impl Host for BundleOnDisk {
        fn ensure_bundle<'a>(
            &'a self,
            _paths: &'a TorPaths,
            _cancel: &'a AtomicBool,
        ) -> BoxFuture<'a, Result<(), BundleError>> {
            Box::pin(async { Ok(()) })
        }
    }

    pub fn manager(paths: TorPaths) -> TorManager {
        TorManager::new(paths, Arc::new(|_: &str, _| {}), Arc::new(BundleOnDisk))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn private_targets_are_rejected() {
        for u in [
            "http://127.0.0.1:8080/x",
            "https://localhost/",
            "https://foo.localhost/",
            "http://10.0.0.5/",
            "http://192.168.1.1/",
            "http://172.16.0.1/",
            "http://169.254.169.254/latest/meta-data",
            "http://0.0.0.0/",
            "http://[::1]/",
            "http://[fe80::1]/",
            "http://[fd00::1]/",
            "http://[::ffff:127.0.0.1]/",
            "https://printer.local/",
            "ftp://example.org/",
            "not a url",
        ] {
            assert!(is_private_target(u), "{u} must be rejected");
        }
    }

    #[test]
    fn public_targets_are_allowed() {
        for u in [
            "https://1.pocketnet.app:8899/rpc/x",
            "https://api.coingecko.com/api/v3/simple/price",
            "http://example.org/",
            "https://abc.onion/",
            "http://8.8.8.8/",
        ] {
            assert!(!is_private_target(u), "{u} must be allowed");
        }
    }

    #[tokio::test]
    async fn fetch_client_is_fail_closed_when_tor_not_ready() {
        let mgr = testing::manager(TorPaths::from_root(std::env::temp_dir().join("tor-test")));
        for status in [
            TorStatus::Off,
            TorStatus::Installing,
            TorStatus::Starting,
            TorStatus::Bootstrapping,
            TorStatus::Failed,
        ] {
            mgr.state.write().await.status = status;
            let err = mgr.pick_client(false).await.err().expect("must refuse");
            assert!(err.starts_with(TOR_NOT_READY), "{err}");
        }
        mgr.state.write().await.status = TorStatus::Ready;
        assert!(mgr.pick_client(false).await.is_ok());
        assert!(mgr.pick_client(true).await.is_ok());
    }

    #[tokio::test]
    async fn media_goes_only_through_tor_and_only_to_public_hosts() {
        let mgr = testing::manager(TorPaths::from_root(std::env::temp_dir().join("tor-test")));
        let timeout = Duration::from_secs(1);
        mgr.state.write().await.status = TorStatus::Bootstrapping;
        let err = mgr
            .fetch_media("https://pocketnet.app:8092/i/a.jpg", 1024, timeout)
            .await
            .unwrap_err();
        assert!(err.starts_with(TOR_NOT_READY), "{err}");
        mgr.state.write().await.status = TorStatus::Ready;
        for url in ["http://127.0.0.1:8080/x.png", "http://localhost/x.png", "file:///etc/passwd"] {
            let err = mgr.fetch_media(url, 1024, timeout).await.unwrap_err();
            assert!(err.contains("rejected"), "{url}: {err}");
        }
    }

    #[tokio::test]
    async fn direct_connections_wait_for_tor_to_be_turned_off() {
        let mgr = testing::manager(TorPaths::from_root(std::env::temp_dir().join("tor-test")));
        assert!(mgr.refuse_direct().await.is_err(), "window not ready");
        assert!(!mgr.confirm_route(false));
        assert!(mgr.refuse_direct().await.is_ok(), "Tor off");
        mgr.state.write().await.status = TorStatus::Ready;
        assert!(mgr.refuse_direct().await.is_err(), "Tor running");
        // Перезапуск с новыми мостами: статус `Off`, а Tor всё ещё включён.
        mgr.state.write().await.status = TorStatus::Off;
        mgr.confirm_route(true);
        let err = mgr.refuse_direct().await.unwrap_err();
        assert!(err.starts_with(TOR_ENABLED), "{err}");
        mgr.stop(false).await;
        assert!(mgr.refuse_direct().await.is_ok());
    }

    #[tokio::test]
    async fn startup_waits_for_window_and_never_assumes_direct() {
        for enabled in [true, false] {
            let mgr = testing::manager(TorPaths::from_root(std::env::temp_dir().join("tor-test")));
            let mut tasks: Vec<_> = (0..5).map(|_| Box::pin(mgr.wait_for_route())).collect();
            for task in &mut tasks {
                assert!(futures_util::poll!(task.as_mut()).is_pending());
            }
            assert!(!mgr.direct_selected());
            assert_eq!(mgr.confirm_route(enabled), enabled);
            for task in &mut tasks {
                assert!(futures_util::poll!(task.as_mut()).is_ready());
            }
            assert!(futures_util::poll!(Box::pin(mgr.wait_for_route())).is_ready());
            assert_eq!(mgr.refuse_direct().await.is_err(), enabled);
            assert_eq!(mgr.confirm_route(false), enabled, "reload cannot override Tor");
            mgr.stop(false).await;
            assert!(mgr.direct_selected());
        }
    }

    /// Ошибка подготовки файлов — `Failed` с причиной, а не вечный `Installing`.
    #[tokio::test]
    async fn bundle_failure_marks_failed() {
        struct Broken;
        impl Host for Broken {
            fn ensure_bundle<'a>(
                &'a self,
                _paths: &'a TorPaths,
                _cancel: &'a AtomicBool,
            ) -> BoxFuture<'a, Result<(), BundleError>> {
                Box::pin(async { Err(BundleError::Failed("no tor".into())) })
            }
        }
        let events = Arc::new(StdMutex::new(Vec::<String>::new()));
        let seen = events.clone();
        let emit: Emitter = Arc::new(move |name: &str, payload| {
            seen.lock().unwrap().push(format!("{name} {}", payload["status"]));
        });
        let paths = TorPaths::from_root(std::env::temp_dir().join("tor-test"));
        let mgr = TorManager::new(paths, emit, Arc::new(Broken));
        assert_eq!(mgr.start().await.unwrap_err(), "no tor");
        let snap = mgr.status().await;
        assert_eq!(snap.status, TorStatus::Failed);
        assert_eq!(snap.message.as_deref(), Some("no tor"));
        assert_eq!(
            *events.lock().unwrap(),
            ["tor:state \"installing\"", "tor:state \"failed\""]
        );
        assert!(mgr.refuse_direct().await.is_err(), "still wanted");
        mgr.stop(false).await;
        assert!(mgr.refuse_direct().await.is_ok());
    }

    #[tokio::test]
    async fn manual_bridges_never_fall_back_or_outlive_tor() {
        let mgr = testing::manager(TorPaths::from_root("test".into()));
        mgr.confirm_route(true);
        let socks = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        {
            let mut st = mgr.state.write().await;
            st.status = TorStatus::Ready;
            st.socks_port = socks.local_addr().unwrap().port();
        }
        assert!(mgr.request_bridges(false, 0).await.is_err());
        assert!(mgr.request_bridges(true, 1).await.is_err());
        let (result, _) = tokio::join!(mgr.request_bridges(true, 0), async {
            drop(socks.accept().await.unwrap());
        });
        assert_eq!(result.unwrap_err(), "tor_bridge_request_failed");
        let (result, _) = tokio::join!(mgr.request_bridges(true, 0), async {
            let _peer = socks.accept().await.unwrap();
            mgr.stop(false).await;
        });
        assert_eq!(result.unwrap_err(), "tor_route_changed");
        assert!(mgr.install_lock.try_lock().is_ok());
    }

    #[tokio::test]
    async fn stop_releases_stalled_install_even_without_next_chunk() {
        struct Stalled;
        impl Host for Stalled {
            fn ensure_bundle<'a>(&'a self, _: &'a TorPaths, _: &'a AtomicBool)
                -> BoxFuture<'a, Result<(), BundleError>> {
                Box::pin(std::future::pending())
            }
        }
        let mgr = TorManager::new(TorPaths::from_root("test".into()), Arc::new(|_, _| {}), Arc::new(Stalled));
        let first = mgr.start();
        tokio::pin!(first);
        assert!(futures_util::poll!(&mut first).is_pending());
        assert!(mgr.install_lock.try_lock().is_err());
        mgr.stop(true).await;
        assert!(futures_util::poll!(&mut first).is_ready());
        assert!(mgr.install_lock.try_lock().is_ok());
        assert!(!mgr.direct_selected());
    }

    #[tokio::test]
    async fn stop_cancels_before_start_and_fences_late_commands() {
        struct Slow;
        impl Host for Slow {
            fn before_start(&self) -> BoxFuture<'_, ()> {
                Box::pin(tokio::task::yield_now())
            }
            fn ensure_bundle<'a>(&'a self, _: &'a TorPaths, _: &'a AtomicBool)
                -> BoxFuture<'a, Result<(), BundleError>> {
                panic!("cancelled start must not install")
            }
        }
        let mgr = TorManager::new(TorPaths::from_root("test".into()), Arc::new(|_, _| {}), Arc::new(Slow));
        let first = mgr.start();
        tokio::pin!(first);
        assert!(futures_util::poll!(&mut first).is_pending());
        let duplicate = mgr.start().await.unwrap();
        assert_eq!(duplicate.status, TorStatus::Installing);
        let off = mgr.stop(false).await;
        assert!(off.revision > duplicate.revision);
        assert!(mgr.start_if_current(Some(duplicate.generation)).await.is_err());
        assert_eq!(first.await.unwrap().status, TorStatus::Off);
        assert!(mgr.direct_selected());
    }
}
