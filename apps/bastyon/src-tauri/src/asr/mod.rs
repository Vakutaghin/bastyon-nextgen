//! Голосовой ввод: распознавание речи прямо на компьютере (whisper.cpp).
//!
//! Запись и распознавание не покидают устройство: микрофон → 16 кГц → нарезка
//! на фразы по паузам (Silero) → whisper → текст в поле ввода. Сеть нужна
//! один раз — скачать модель, и под Tor это идёт через Tor.
//!
//! События для интерфейса:
//! - `asr:install-progress` { model, received, total } — скачивание модели;
//! - `asr:level` { session, level, speaking } — громкость 0..1, ~20 раз в секунду;
//! - `asr:state` { session, loading, pending } — модель грузится / фраз в очереди;
//! - `asr:partial` { session, seq, text } — черновик фразы `seq`, пока её
//!   говорят (draft.rs); заменяется следующим черновиком или её текстом;
//! - `asr:text` { session, seq, text } — распознанная фраза, по порядку; текст
//!   может быть пустым — тогда черновик фразы просто убирается;
//! - `asr:end` { session, reason, error } — сессия закончилась
//!   (stopped | cancelled | error).

mod capture;
mod draft;
mod engine;
mod keep_awake;
pub mod models;
mod resample;
mod segmenter;

use models::{model_spec, AsrPaths, ModelSpec, MODELS, VAD_MODEL};
use serde::Serialize;
use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, State};
use tokio::sync::watch;

use crate::tor::TorManager;

/// Модель выгружается из памяти после такого простоя.
const ENGINE_IDLE: Duration = Duration::from_secs(5 * 60);
/// Первые секунды микрофона из одних точных нулей: macOS так отдаёт звук,
/// когда доступ к микрофону запрещён (или микрофон выключен кнопкой).
const SILENT_MIC_SECS: f32 = 1.5;
const LEVEL_EVERY: Duration = Duration::from_millis(50);

// ---------------------------------------------------------------------------
// Рабочий поток распознавания: владеет моделью, берёт фразы по очереди.
// ---------------------------------------------------------------------------

enum EngineJob {
    Warmup {
        model_file: String,
        done: mpsc::Sender<Result<(), String>>,
    },
    Transcribe {
        model_file: String,
        samples: Vec<f32>,
        language: String,
        prompt: String,
        /// Знаки ставит модель; нет — человек голосом.
        punctuate: bool,
        pass: engine::Pass,
        /// Прерывает и ещё не начатый расчёт, и идущий.
        cancelled: Arc<AtomicBool>,
        reply: mpsc::Sender<Result<String, String>>,
    },
}

struct EngineWorker {
    tx: Mutex<Option<mpsc::Sender<EngineJob>>>,
}

impl EngineWorker {
    fn new() -> Self {
        Self {
            tx: Mutex::new(None),
        }
    }

    fn send(&self, job: EngineJob) {
        let mut guard = self.tx.lock().unwrap_or_else(|p| p.into_inner());
        let job = match guard.as_ref() {
            Some(tx) => match tx.send(job) {
                Ok(()) => return,
                // Поток распознавания упал — поднимаем новый.
                Err(mpsc::SendError(job)) => job,
            },
            None => job,
        };
        let (tx, rx) = mpsc::channel();
        let spawned = std::thread::Builder::new()
            .name("asr-engine".into())
            .spawn(move || engine_loop(rx));
        if spawned.is_ok() {
            let _ = tx.send(job);
            *guard = Some(tx);
        }
    }
}

/// Загрузить модель, если в памяти другая или никакой.
fn ensure_engine(engine: &mut Option<engine::Engine>, file: &str) -> Result<(), String> {
    if engine.as_ref().map(|e| e.model_file() != file).unwrap_or(true) {
        // Сначала освобождаем прежнюю: две модели в памяти разом не нужны.
        *engine = None;
        *engine = Some(engine::Engine::load(file)?);
    }
    Ok(())
}

fn engine_loop(rx: mpsc::Receiver<EngineJob>) {
    let mut engine: Option<engine::Engine> = None;
    loop {
        match rx.recv_timeout(ENGINE_IDLE) {
            Ok(EngineJob::Warmup { model_file, done }) => {
                let _ = done.send(ensure_engine(&mut engine, &model_file));
            }
            Ok(EngineJob::Transcribe {
                model_file,
                samples,
                language,
                prompt,
                punctuate,
                pass,
                cancelled,
                reply,
            }) => {
                if cancelled.load(Ordering::Relaxed) {
                    continue;
                }
                let result = ensure_engine(&mut engine, &model_file).and_then(|_| {
                    engine.as_ref().expect("engine just loaded").transcribe(
                        &samples, &language, &prompt, punctuate, pass, &cancelled,
                    )
                });
                let _ = reply.send(result);
            }
            // Простой: освобождаем память, поток остаётся ждать новых фраз.
            Err(mpsc::RecvTimeoutError::Timeout) => engine = None,
            Err(mpsc::RecvTimeoutError::Disconnected) => break,
        }
    }
}

// ---------------------------------------------------------------------------
// Менеджер и команды
// ---------------------------------------------------------------------------

struct SessionControl {
    id: u32,
    cmd: mpsc::Sender<SessionCmd>,
}

enum SessionCmd {
    Stop,
    Cancel,
}

pub struct AsrManager {
    paths: AsrPaths,
    engine: Arc<EngineWorker>,
    session: Mutex<Option<SessionControl>>,
    next_session: AtomicU32,
    install_cancel: Mutex<Option<watch::Sender<bool>>>,
    installing: Mutex<Option<String>>,
}

impl AsrManager {
    /// Каталог моделей — для места на диске (crate::storage).
    pub fn dir(&self) -> &std::path::Path {
        &self.paths.dir
    }

    fn new(paths: AsrPaths) -> Self {
        Self {
            paths,
            engine: Arc::new(EngineWorker::new()),
            session: Mutex::new(None),
            next_session: AtomicU32::new(1),
            install_cancel: Mutex::new(None),
            installing: Mutex::new(None),
        }
    }
}

pub fn init(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    let dir = app
        .path()
        .app_data_dir()
        .or_else(|_| app.path().app_local_data_dir())?
        .join("asr");
    std::fs::create_dir_all(&dir)?;
    // Недокачанное с прошлого запуска.
    if let Ok(entries) = std::fs::read_dir(&dir) {
        for entry in entries.flatten() {
            if entry.path().extension().map(|e| e == "part").unwrap_or(false) {
                let _ = std::fs::remove_file(entry.path());
            }
        }
    }
    let paths = AsrPaths::new(dir);
    if let Err(e) = paths.init_wanted() {
        log::warn!("[asr] models list: {e}");
    }
    paths.remove_orphans();
    app.manage(AsrManager::new(paths));
    schedule_update(app.clone());
    Ok(())
}

/// Когда пробовать скачать модели после запуска: сразу после запуска сеть и
/// Tor заняты своим.
const UPDATE_DELAYS: [Duration; 2] = [Duration::from_secs(90), Duration::from_secs(15 * 60)];

/// Модель, которую человек скачал, а приложение теперь закрепляет другой
/// файл, — скачать снова, как будто он нажал «Скачать»: интерфейс покажет
/// ход скачивания. Движок распознавания — часть приложения и обновляется
/// вместе с ним.
fn schedule_update(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        for delay in UPDATE_DELAYS {
            crate::fetch::wait_for_background(&app.state::<crate::tor::TorManager>(), delay).await;
            let outdated = app.state::<AsrManager>().paths.outdated();
            if outdated.is_empty() {
                return;
            }
            let mut done = true;
            for id in outdated {
                let mgr = app.state::<AsrManager>();
                let tor = app.state::<TorManager>();
                if let Err(e) = install_model(&app, &mgr, &tor, id.to_string()).await {
                    log::warn!("[asr] model {id} update: {e}");
                    done = false;
                    break;
                }
                log::info!("[asr] model {id} downloaded again");
            }
            if done {
                return;
            }
        }
    });
}

/// Остановить запись при выходе: микрофон не должен оставаться открытым.
pub fn shutdown_on_exit(mgr: &AsrManager) {
    if let Some(s) = mgr.session.lock().unwrap_or_else(|p| p.into_inner()).take() {
        let _ = s.cmd.send(SessionCmd::Cancel);
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AsrModelInfo {
    id: &'static str,
    size: u64,
    installed: bool,
    /// Работает прежний файл модели: нынешний (быстрее) можно скачать —
    /// компьютер и сам скачает его в фоне.
    upgradable: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AsrStatus {
    /// Процессор подходит (x86-64 без AVX2 — нет).
    supported: bool,
    /// Считает видеокарта (Metal на Apple Silicon).
    gpu: bool,
    models: Vec<AsrModelInfo>,
    /// Какая модель сейчас скачивается.
    installing: Option<String>,
}

#[tauri::command]
pub fn asr_status(mgr: State<'_, AsrManager>) -> AsrStatus {
    let installed = mgr.paths.installed_models();
    AsrStatus {
        supported: engine::cpu_supported(),
        gpu: engine::use_gpu(),
        models: MODELS
            .iter()
            .map(|m| AsrModelInfo {
                id: m.id,
                size: m.size + if mgr.paths.is_installed(&VAD_MODEL) { 0 } else { VAD_MODEL.size },
                installed: installed.contains(&m.id),
                upgradable: installed.contains(&m.id) && !mgr.paths.is_current(m),
            })
            .collect(),
        installing: mgr.installing.lock().unwrap_or_else(|p| p.into_inner()).clone(),
    }
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct InstallProgress {
    model: String,
    received: u64,
    total: u64,
}

/// Скачать модель (и детектор речи, если его ещё нет).
#[tauri::command]
pub async fn asr_install(
    app: AppHandle,
    mgr: State<'_, AsrManager>,
    tor: State<'_, TorManager>,
    model: String,
) -> Result<(), String> {
    install_model(&app, &mgr, &tor, model).await
}

async fn install_model(
    app: &AppHandle,
    mgr: &AsrManager,
    tor: &TorManager,
    model: String,
) -> Result<(), String> {
    let spec = model_spec(&model).ok_or_else(|| "unknown_model".to_string())?;
    let (cancel_tx, mut cancel_rx) = watch::channel(false);
    {
        let mut slot = mgr.install_cancel.lock().unwrap_or_else(|p| p.into_inner());
        if slot.is_some() {
            return Err("busy".into());
        }
        *slot = Some(cancel_tx);
    }
    *mgr.installing.lock().unwrap_or_else(|p| p.into_inner()) = Some(model.clone());

    let result = async {
        let client = crate::fetch::download_client(tor).await?;
        let need_vad = !mgr.paths.is_current(&VAD_MODEL);
        // Прежний файл модели работает, но качаем нынешний — он заменит его.
        let need_model = !mgr.paths.is_current(spec);
        let total = if need_vad { VAD_MODEL.size } else { 0 } + if need_model { spec.size } else { 0 };
        let mut done: u64 = 0;
        let mut last_emit = Instant::now() - LEVEL_EVERY;
        let mut steps: Vec<&ModelSpec> = Vec::new();
        if need_vad {
            steps.push(&VAD_MODEL);
        }
        if need_model {
            steps.push(spec);
        }
        for step in steps {
            let dest = mgr.paths.file(step);
            client.route.run(async { models::download(&client.http, step, &dest, &mut cancel_rx, |received, _| {
                if last_emit.elapsed() >= Duration::from_millis(100) || received == step.size {
                    last_emit = Instant::now();
                    let _ = app.emit(
                        "asr:install-progress",
                        InstallProgress {
                            model: model.clone(),
                            received: done + received,
                            total,
                        },
                    );
                }
            })
            .await
            .map_err(|e| e.to_string()) }).await?;
            done += step.size;
        }
        if let Err(e) = mgr.paths.remember(&model) {
            log::warn!("[asr] models list: {e}");
        }
        // Нынешний файл на месте — прежний больше не нужен.
        mgr.paths.remove_orphans();
        Ok::<(), String>(())
    }
    .await;

    *mgr.install_cancel.lock().unwrap_or_else(|p| p.into_inner()) = None;
    *mgr.installing.lock().unwrap_or_else(|p| p.into_inner()) = None;
    result
}

#[tauri::command]
pub fn asr_cancel_install(mgr: State<'_, AsrManager>) {
    if let Some(tx) = mgr.install_cancel.lock().unwrap_or_else(|p| p.into_inner()).as_ref() {
        let _ = tx.send(true);
    }
}

/// Удалить модель. Последняя уходит вместе с детектором речи.
#[tauri::command]
pub fn asr_remove(mgr: State<'_, AsrManager>, model: String) -> Result<(), String> {
    let spec = model_spec(&model).ok_or_else(|| "unknown_model".to_string())?;
    if let Some(s) = mgr.session.lock().unwrap_or_else(|p| p.into_inner()).take() {
        let _ = s.cmd.send(SessionCmd::Cancel);
    }
    mgr.paths.remove(spec).map_err(|e| format!("remove_failed: {e}"))?;
    if let Err(e) = mgr.paths.forget(&model) {
        log::warn!("[asr] models list: {e}");
    }
    if mgr.paths.installed_models().is_empty() {
        let _ = std::fs::remove_file(mgr.paths.file(&VAD_MODEL));
    }
    Ok(())
}

/// Коды языков интерфейса → коды whisper.
fn whisper_language(lang: &str) -> String {
    let code = match lang {
        "kr" => "ko",
        other => other,
    };
    if whisper_rs::get_lang_id(code).is_some() {
        code.to_string()
    } else {
        "auto".to_string()
    }
}

/// Начать диктовку. Возвращает id сессии; прежняя сессия отменяется.
#[tauri::command]
pub fn asr_start(
    app: AppHandle,
    mgr: State<'_, AsrManager>,
    model: String,
    language: String,
    prompt: String,
    // Нет поля (старая страница) — знаки ставит модель, как раньше.
    punctuation: Option<bool>,
) -> Result<u32, String> {
    if !engine::cpu_supported() {
        return Err("unsupported_cpu".into());
    }
    let spec = model_spec(&model).ok_or_else(|| "unknown_model".to_string())?;
    if !mgr.paths.is_installed(spec) || !mgr.paths.is_installed(&VAD_MODEL) {
        return Err("model_missing".into());
    }
    let id = mgr.next_session.fetch_add(1, Ordering::Relaxed);
    let (cmd_tx, cmd_rx) = mpsc::channel();
    {
        let mut slot = mgr.session.lock().unwrap_or_else(|p| p.into_inner());
        if let Some(prev) = slot.take() {
            let _ = prev.cmd.send(SessionCmd::Cancel);
        }
        *slot = Some(SessionControl { id, cmd: cmd_tx });
    }
    let session = Session {
        app: app.clone(),
        id,
        model_file: mgr.paths.installed_file(spec).to_string_lossy().to_string(),
        vad_file: mgr.paths.file(&VAD_MODEL).to_string_lossy().to_string(),
        language: whisper_language(&language),
        context: prompt,
        punctuate: punctuation.unwrap_or(true),
        engine: mgr.engine.clone(),
    };
    std::thread::Builder::new()
        .name("asr-session".into())
        .spawn(move || session.run(cmd_rx))
        .map_err(|e| format!("engine_error: {e}"))?;
    Ok(id)
}

fn send_session(mgr: &AsrManager, session: u32, cmd: SessionCmd) {
    let slot = mgr.session.lock().unwrap_or_else(|p| p.into_inner());
    if let Some(s) = slot.as_ref().filter(|s| s.id == session) {
        let _ = s.cmd.send(cmd);
    }
}

/// Закончить: дораспознать сказанное и закрыть микрофон.
#[tauri::command]
pub fn asr_stop(mgr: State<'_, AsrManager>, session: u32) {
    send_session(&mgr, session, SessionCmd::Stop);
}

/// Прервать без распознавания хвоста.
#[tauri::command]
pub fn asr_cancel(mgr: State<'_, AsrManager>, session: u32) {
    send_session(&mgr, session, SessionCmd::Cancel);
}

/// Открыть системные настройки доступа к микрофону. Адрес зашит здесь:
/// разрешать странице открывать ms-settings: и x-apple.systempreferences:
/// целиком незачем. В Linux общего места для этого нет.
#[tauri::command]
pub fn asr_open_mic_settings(app: AppHandle) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    let url = if cfg!(target_os = "windows") {
        "ms-settings:privacy-microphone"
    } else if cfg!(target_os = "macos") {
        "x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone"
    } else {
        return Err("unsupported".into());
    };
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| e.to_string())
}

// ---------------------------------------------------------------------------
// Сессия диктовки
// ---------------------------------------------------------------------------

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct LevelEvent {
    session: u32,
    level: f32,
    speaking: bool,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct StateEvent {
    session: u32,
    loading: bool,
    pending: u32,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct TextEvent {
    session: u32,
    seq: u32,
    text: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct PartialEvent {
    session: u32,
    seq: u32,
    text: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct EndEvent {
    session: u32,
    reason: &'static str,
    error: Option<String>,
}

/// Нарезка на фразы в своём потоке. Детектор может надолго задуматься
/// (первая загрузка Metal держит общую инициализацию ggml, занятый процессор),
/// а запись с микрофона и индикатор громкости ждать не должны: звук копится в
/// канале, детектор его догоняет.
struct VadWorker {
    input: Option<mpsc::Sender<VadInput>>,
    output: mpsc::Receiver<Result<VadOutput, String>>,
    speaking: Arc<AtomicBool>,
    /// Распознавание свободно: отдать черновик начатой фразы, как наберётся.
    want_draft: Arc<AtomicBool>,
}

enum VadInput {
    Samples(Vec<f32>),
    Finish,
}

enum VadOutput {
    Phrase(Vec<f32>),
    /// Начатая фраза: её номер и звук до сих пор.
    Draft(u32, Vec<f32>),
}

impl VadWorker {
    fn spawn(vad_file: String) -> Self {
        let (in_tx, in_rx) = mpsc::channel::<VadInput>();
        let (out_tx, out_rx) = mpsc::channel();
        let speaking = Arc::new(AtomicBool::new(false));
        let flag = speaking.clone();
        let want_draft = Arc::new(AtomicBool::new(false));
        let want = want_draft.clone();
        let spawned = std::thread::Builder::new()
            .name("asr-vad".into())
            .spawn(move || {
                let detector = match engine::SileroDetector::load(&vad_file) {
                    Ok(d) => d,
                    Err(e) => {
                        let _ = out_tx.send(Err(e));
                        return;
                    }
                };
                let mut segmenter = segmenter::Segmenter::new(detector);
                while let Ok(input) = in_rx.recv() {
                    let result = match input {
                        VadInput::Samples(samples) => segmenter.push(&samples),
                        VadInput::Finish => {
                            match segmenter.finish() {
                                Ok(Some(tail)) => {
                                    let _ = out_tx.send(Ok(VadOutput::Phrase(tail)));
                                }
                                Ok(None) => {}
                                Err(e) => {
                                    let _ = out_tx.send(Err(e));
                                }
                            }
                            break;
                        }
                    };
                    flag.store(segmenter.speaking(), Ordering::Relaxed);
                    match result {
                        Ok(utterances) => {
                            for u in utterances {
                                if out_tx.send(Ok(VadOutput::Phrase(u))).is_err() {
                                    return;
                                }
                            }
                            if want.load(Ordering::Relaxed) {
                                if let Some((phrase, samples)) = segmenter.draft() {
                                    want.store(false, Ordering::Relaxed);
                                    let _ = out_tx.send(Ok(VadOutput::Draft(phrase, samples)));
                                }
                            }
                        }
                        Err(e) => {
                            let _ = out_tx.send(Err(e));
                            return;
                        }
                    }
                }
            });
        if let Err(e) = spawned {
            let (err_tx, err_rx) = mpsc::channel();
            let _ = err_tx.send(Err(format!("engine_error: {e}")));
            return Self {
                input: None,
                output: err_rx,
                speaking,
                want_draft,
            };
        }
        Self {
            input: Some(in_tx),
            output: out_rx,
            speaking,
            want_draft,
        }
    }

    fn want_draft(&self, want: bool) {
        self.want_draft.store(want, Ordering::Relaxed);
    }

    fn speaking(&self) -> bool {
        self.speaking.load(Ordering::Relaxed)
    }

    fn push(&self, samples: Vec<f32>) {
        if let Some(tx) = &self.input {
            let _ = tx.send(VadInput::Samples(samples));
        }
    }

    /// Готовая фраза или черновик, если есть; ошибка детектора заканчивает сессию.
    fn try_next(&self) -> Result<Option<VadOutput>, String> {
        match self.output.try_recv() {
            Ok(Ok(u)) => Ok(Some(u)),
            Ok(Err(e)) => Err(e),
            Err(_) => Ok(None),
        }
    }

    /// Запись закончена: дождаться, пока детектор дорежет накопленное.
    fn finish(mut self) -> Result<Vec<Vec<f32>>, String> {
        if let Some(tx) = self.input.take() {
            let _ = tx.send(VadInput::Finish);
        }
        let mut out = Vec::new();
        // Поток детектора закрывает канал, когда отдал последнюю фразу.
        for item in self.output.iter() {
            if let VadOutput::Phrase(u) = item? {
                out.push(u);
            }
        }
        Ok(out)
    }
}

struct Session {
    app: AppHandle,
    id: u32,
    model_file: String,
    vad_file: String,
    language: String,
    /// Текст перед курсором и уже распознанное — подсказка модели.
    context: String,
    /// Знаки ставит модель; нет — человек голосовыми командами.
    punctuate: bool,
    engine: Arc<EngineWorker>,
}

type Pending = VecDeque<(u32, mpsc::Receiver<Result<String, String>>)>;

/// Громкость фрагмента 0..1: -60 дБ и тише — ноль, -10 дБ — максимум.
fn level_of(samples: &[f32]) -> f32 {
    if samples.is_empty() {
        return 0.0;
    }
    let rms = (samples.iter().map(|s| s * s).sum::<f32>() / samples.len() as f32).sqrt();
    let db = 20.0 * rms.max(1e-9).log10();
    ((db + 60.0) / 50.0).clamp(0.0, 1.0)
}

impl Session {
    fn run(mut self, cmd: mpsc::Receiver<SessionCmd>) {
        let (reason, error) = match self.listen(cmd) {
            Ok(reason) => (reason, None),
            Err(e) => ("error", Some(e)),
        };
        if let Some(e) = &error {
            log::warn!("asr session {}: {e}", self.id);
        }
        // Сессия больше не активна: следующий asr_stop с этим id ничего не сделает.
        if let Some(mgr) = self.app.try_state::<AsrManager>() {
            let mut slot = mgr.session.lock().unwrap_or_else(|p| p.into_inner());
            if slot.as_ref().map(|s| s.id == self.id).unwrap_or(false) {
                *slot = None;
            }
        }
        let _ = self.app.emit(
            "asr:end",
            EndEvent {
                session: self.id,
                reason,
                error,
            },
        );
    }

    fn listen(&mut self, cmd: mpsc::Receiver<SessionCmd>) -> Result<&'static str, String> {
        let _awake = keep_awake::KeepAwake::begin("Voice input");
        // Модель грузится, пока человек начинает говорить.
        let (warm_tx, warm_rx) = mpsc::channel();
        self.engine.send(EngineJob::Warmup {
            model_file: self.model_file.clone(),
            done: warm_tx,
        });
        let mut loading = true;
        self.emit_state(true, 0);

        let vad = VadWorker::spawn(self.vad_file.clone());
        let (audio_tx, audio_rx) = mpsc::channel::<Vec<f32>>();
        let (err_tx, err_rx) = mpsc::channel::<String>();
        let (capture, rate) = capture::start(audio_tx, err_tx)?;
        let mut resampler = resample::Resampler::new(rate);

        let cancelled = Arc::new(AtomicBool::new(false));
        let mut pending: Pending = VecDeque::new();
        let mut seq: u32 = 0;
        let mut drafts = draft::DraftSlot::default();
        let mut last_level = Instant::now() - LEVEL_EVERY;
        let mut heard_samples: usize = 0;
        let mut heard_sound = false;

        let outcome = loop {
            match cmd.try_recv() {
                Ok(SessionCmd::Stop) => break "stopped",
                Ok(SessionCmd::Cancel) | Err(mpsc::TryRecvError::Disconnected) => break "cancelled",
                Err(mpsc::TryRecvError::Empty) => {}
            }
            if let Ok(e) = err_rx.try_recv() {
                cancelled.store(true, Ordering::Relaxed);
                return Err(e);
            }
            if loading {
                match warm_rx.try_recv() {
                    Ok(Ok(())) => {
                        loading = false;
                        self.emit_state(false, pending.len() as u32);
                    }
                    Ok(Err(e)) => {
                        cancelled.store(true, Ordering::Relaxed);
                        return Err(e);
                    }
                    Err(_) => {}
                }
            }
            match audio_rx.recv_timeout(Duration::from_millis(40)) {
                Ok(chunk) => {
                    if !heard_sound {
                        heard_sound = chunk.iter().any(|s| *s != 0.0);
                        heard_samples += chunk.len();
                        if !heard_sound && heard_samples as f32 >= rate as f32 * SILENT_MIC_SECS {
                            return Err("mic_denied".into());
                        }
                    }
                    let samples = resampler.process(&chunk);
                    if last_level.elapsed() >= LEVEL_EVERY {
                        last_level = Instant::now();
                        let _ = self.app.emit(
                            "asr:level",
                            LevelEvent {
                                session: self.id,
                                level: level_of(&samples),
                                speaking: vad.speaking(),
                            },
                        );
                    }
                    vad.push(samples);
                }
                Err(mpsc::RecvTimeoutError::Timeout) => {}
                Err(mpsc::RecvTimeoutError::Disconnected) => {
                    return Err("mic_error: capture stopped".into());
                }
            }
            while let Some(out) = vad.try_next()? {
                match out {
                    VadOutput::Phrase(utterance) => {
                        drafts.supersede(seq);
                        self.submit(utterance, &cancelled, &mut pending, &mut seq, loading);
                    }
                    // Черновик ещё не законченной фразы, и распознавание свободно.
                    VadOutput::Draft(phrase, samples) => {
                        if phrase == seq && pending.is_empty() && !drafts.busy() && !loading {
                            self.submit_draft(phrase, samples, &mut drafts);
                        }
                    }
                }
            }
            self.collect(&mut pending, false, loading)?;
            if let Some((phrase, text)) = drafts.poll() {
                if phrase == seq {
                    let _ = self.app.emit(
                        "asr:partial",
                        PartialEvent {
                            session: self.id,
                            seq: phrase,
                            text,
                        },
                    );
                }
            }
            vad.want_draft(!loading && pending.is_empty() && !drafts.busy());
        };
        drop(capture);
        drafts.abort();

        if outcome == "cancelled" {
            cancelled.store(true, Ordering::Relaxed);
            return Ok(outcome);
        }
        let _ = self.app.emit(
            "asr:level",
            LevelEvent {
                session: self.id,
                level: 0.0,
                speaking: false,
            },
        );
        // Хвост: детектор дорабатывает накопленное и отдаёт последнюю фразу.
        for utterance in vad.finish()? {
            self.submit(utterance, &cancelled, &mut pending, &mut seq, loading);
        }
        if loading {
            match warm_rx.recv() {
                Ok(Err(e)) => return Err(e),
                _ => self.emit_state(false, pending.len() as u32),
            }
        }
        self.collect(&mut pending, true, false)?;
        Ok(outcome)
    }

    fn submit(
        &mut self,
        samples: Vec<f32>,
        cancelled: &Arc<AtomicBool>,
        pending: &mut Pending,
        seq: &mut u32,
        loading: bool,
    ) {
        let (reply, rx) = mpsc::channel();
        self.engine.send(EngineJob::Transcribe {
            model_file: self.model_file.clone(),
            samples,
            language: self.language.clone(),
            prompt: self.context.clone(),
            punctuate: self.punctuate,
            pass: engine::Pass::Phrase,
            cancelled: cancelled.clone(),
            reply,
        });
        pending.push_back((*seq, rx));
        *seq += 1;
        self.emit_state(loading, pending.len() as u32);
    }

    fn submit_draft(&self, phrase: u32, samples: Vec<f32>, drafts: &mut draft::DraftSlot) {
        let (reply, rx) = mpsc::channel();
        let abort = Arc::new(AtomicBool::new(false));
        self.engine.send(EngineJob::Transcribe {
            model_file: self.model_file.clone(),
            samples,
            language: self.language.clone(),
            prompt: self.context.clone(),
            punctuate: self.punctuate,
            pass: engine::Pass::Draft,
            cancelled: abort.clone(),
            reply,
        });
        drafts.started(phrase, abort, rx);
    }

    /// Отдать готовые фразы по порядку; `wait` — дождаться всех.
    fn collect(&mut self, pending: &mut Pending, wait: bool, loading: bool) -> Result<(), String> {
        let before = pending.len();
        while let Some((seq, rx)) = pending.front() {
            let result = if wait {
                rx.recv().map_err(|_| "engine_error: worker stopped".to_string())?
            } else {
                match rx.try_recv() {
                    Ok(r) => r,
                    Err(mpsc::TryRecvError::Empty) => break,
                    Err(mpsc::TryRecvError::Disconnected) => {
                        return Err("engine_error: worker stopped".into())
                    }
                }
            };
            let seq = *seq;
            pending.pop_front();
            let text = result?;
            if !text.is_empty() {
                self.context.push(' ');
                self.context.push_str(&text);
            }
            // И пустой: у фразы мог быть черновик, его надо убрать.
            let _ = self.app.emit(
                "asr:text",
                TextEvent {
                    session: self.id,
                    seq,
                    text,
                },
            );
        }
        if pending.len() != before {
            self.emit_state(loading, pending.len() as u32);
        }
        Ok(())
    }

    fn emit_state(&self, loading: bool, pending: u32) {
        let _ = self.app.emit(
            "asr:state",
            StateEvent {
                session: self.id,
                loading,
                pending,
            },
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn languages_map_to_whisper_codes() {
        assert_eq!(whisper_language("ru"), "ru");
        assert_eq!(whisper_language("kr"), "ko");
        assert_eq!(whisper_language("zh"), "zh");
        assert_eq!(whisper_language("sr"), "sr");
        assert_eq!(whisper_language("xx"), "auto");
    }

    #[test]
    fn level_is_scaled_to_the_meter() {
        assert_eq!(level_of(&[]), 0.0);
        assert_eq!(level_of(&[0.0; 100]), 0.0);
        assert!(level_of(&[0.5; 100]) > 0.95);
        let quiet = level_of(&[0.01; 100]); // -40 дБ
        assert!(quiet > 0.3 && quiet < 0.5, "{quiet}");
    }
}

/// Живой прогон на настоящих моделях и записях: нужны файлы в
/// `BASTYON_ASR_DIR` (модели) и `BASTYON_ASR_WAV` (16 кГц моно WAV).
#[cfg(test)]
mod live_tests {
    use super::segmenter::Segmenter;
    use super::*;

    #[test]
    #[ignore]
    fn live_segments_and_transcribes_a_recording() {
        let dir = std::env::var("BASTYON_ASR_DIR").expect("BASTYON_ASR_DIR");
        let wav = std::env::var("BASTYON_ASR_WAV").expect("BASTYON_ASR_WAV");
        let model = std::env::var("BASTYON_ASR_MODEL").unwrap_or_else(|_| "small".into());
        let paths = AsrPaths::new(dir.into());
        let spec = model_spec(&model).unwrap();
        let (audio, rate) = capture::read_wav(&std::fs::read(wav).unwrap()).unwrap();
        let mut resampler = resample::Resampler::new(rate);
        let detector = engine::SileroDetector::load(&paths.file(&VAD_MODEL).to_string_lossy()).unwrap();
        let mut seg = Segmenter::new(detector);
        let engine = engine::Engine::load(&paths.file(spec).to_string_lossy()).unwrap();
        let lang = std::env::var("BASTYON_ASR_LANG").unwrap_or_else(|_| "ru".into());
        let keep = AtomicBool::new(false);
        // Черновики — как в сессии: один в расчёте, следующий — когда тот
        // готов. Запись идёт «в реальном времени»: звук, пришедший за время
        // расчёта черновика, нарезается до следующего.
        let mut phrases = Vec::new();
        let mut owed = Duration::ZERO;
        for chunk in audio.chunks(rate as usize / 50) {
            phrases.extend(seg.push(&resampler.process(chunk)).unwrap());
            owed = owed.saturating_sub(Duration::from_millis(20));
            if owed.is_zero() {
                if let Some((n, d)) = seg.draft() {
                    let t0 = Instant::now();
                    let text = engine
                        .transcribe(&d, &lang, "", true, engine::Pass::Draft, &keep)
                        .unwrap();
                    owed = t0.elapsed();
                    println!(
                        "  draft #{n} {:.1}s → {:.2}s: {text}",
                        d.len() as f32 / 16_000.0,
                        owed.as_secs_f32()
                    );
                }
            }
        }
        phrases.extend(seg.finish().unwrap());
        let mut context = String::new();
        for p in &phrases {
            let t0 = Instant::now();
            let text = engine
                .transcribe(p, &lang, &context, true, engine::Pass::Phrase, &keep)
                .unwrap();
            println!(
                "phrase {:.1}s → {:.2}s: {text}",
                p.len() as f32 / 16_000.0,
                t0.elapsed().as_secs_f32()
            );
            context.push(' ');
            context.push_str(&text);
        }
        // Прерванный расчёт отпускает модель быстро, а не досчитывает фразу.
        let abort = Arc::new(AtomicBool::new(false));
        let flag = abort.clone();
        let stopper = std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(30));
            flag.store(true, Ordering::Relaxed);
        });
        let t0 = Instant::now();
        let aborted = engine.transcribe(&phrases[0], &lang, "", true, engine::Pass::Phrase, &abort);
        stopper.join().unwrap();
        println!("aborted after {:.2}s: {aborted:?}", t0.elapsed().as_secs_f32());
        assert_eq!(aborted, Err("cancelled".into()));
        assert!(!phrases.is_empty());
    }
}
