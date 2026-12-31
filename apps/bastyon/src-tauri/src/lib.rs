mod app_badge;
mod app_menu;
mod asr;
mod desktop_prefs;
mod fetch;
mod ffmpeg;
mod ipfs;
mod main_window;
#[cfg(all(test, not(bastyon_cef)))]
mod matrix_http_tests;
mod mesh;
mod node_link;
mod offline;
mod saved_labels;
mod startup;
mod storage;
mod system_info;
mod tor;
mod tray;

use tauri::{Emitter, Manager, RunEvent};
use tauri_plugin_global_shortcut::{Code, Modifiers, Shortcut, ShortcutState};
// register() нужен только там, где хоткеи регистрируются (debug / фича devtools).
#[cfg(any(debug_assertions, feature = "devtools"))]
use tauri_plugin_global_shortcut::GlobalShortcutExt;
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::{BufRead, BufReader, Write};
use std::process::{Command, Stdio};
use std::env;
use std::sync::Arc;
use tokio::sync::Mutex;

#[derive(Debug, Serialize, Deserialize)]
struct VideoMetadata {
    width: u32,
    height: u32,
    duration: f64,
    fps: f64,
    has_audio: bool,
    video_bitrate: Option<u32>,
    audio_bitrate: Option<u32>,
    mime_type: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
struct TranscodeResult {
    output_path: String,
    width: u32,
    height: u32,
    duration: f64,
    file_size: u64,
}

/// Префиксы временных файлов транскодера. Только такие пути принимают
/// команды `delete_temp_file` / `get_video_metadata` / `transcode_video`
/// (аудит V17): раньше webview мог подсунуть любой путь — удалить произвольный
/// файл, отдать ffprobe чужой файл, перезаписать что угодно через `ffmpeg -y`.
const TEMP_INPUT_PREFIX: &str = "tauri_video_";
const TEMP_OUTPUT_PREFIX: &str = "tauri_output_";

/// Имя без директорий и служебных символов — для `save_temp_file`.
fn sanitize_temp_file_name(name: &str) -> String {
    let base = std::path::Path::new(name)
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_default();
    let cleaned: String = base
        .chars()
        .map(|c| if c.is_alphanumeric() || c == '.' || c == '-' || c == '_' { c } else { '_' })
        .collect();
    if cleaned.is_empty() || cleaned == "." || cleaned == ".." {
        "file".to_string()
    } else {
        cleaned
    }
}

/// Кандидаты на путь к ffmpeg/ffprobe помимо PATH (S32).
///
/// GUI-процесс на macOS наследует PATH от launchd, а не от shell: `/opt/homebrew/bin`
/// и `/usr/local/bin` туда не попадают, поэтому запущенное из Dock приложение
/// говорило «установите ffmpeg», а то же самое из терминала работало.
#[cfg(target_os = "macos")]
const EXTRA_TOOL_DIRS: &[&str] = &[
    "/opt/homebrew/bin",
    "/usr/local/bin",
    "/opt/local/bin",
    "/usr/bin",
];
#[cfg(target_os = "linux")]
const EXTRA_TOOL_DIRS: &[&str] = &["/usr/bin", "/usr/local/bin", "/snap/bin", "/var/lib/flatpak/exports/bin"];
#[cfg(not(any(target_os = "macos", target_os = "linux")))]
const EXTRA_TOOL_DIRS: &[&str] = &[];

/// Ищет бинарь в известных каталогах. `None` — пусть решает PATH.
fn find_tool_in_known_dirs(name: &str) -> Option<String> {
    for dir in EXTRA_TOOL_DIRS {
        let candidate = std::path::Path::new(dir).join(name);
        if candidate.is_file() {
            return Some(candidate.to_string_lossy().to_string());
        }
    }
    None
}

/// Имя/путь бинаря для `Command::new`. Сначала модуль сжатия, если его
/// скачали (сборка с x264, проверенная), потом PATH, потом известные каталоги
/// пакетных менеджеров.
fn tool_command(name: &str) -> String {
    if let Some(path) = ffmpeg::module_binary(name) {
        return path.to_string_lossy().to_string();
    }
    if Command::new(name)
        .arg("-version")
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .map(|st| st.success())
        .unwrap_or(false)
    {
        return name.to_string();
    }
    find_tool_in_known_dirs(name).unwrap_or_else(|| name.to_string())
}

/// Текущий процесс ffmpeg транскода — чтобы `cancel_transcode` мог его убить
/// (S27: раньше «Отмена» только прятала UI, а ffmpeg продолжал жечь CPU и
/// дописывать 4-гигабайтный temp).
static TRANSCODE_CHILD: std::sync::Mutex<Option<std::process::Child>> =
    std::sync::Mutex::new(None);
/// Пользователь нажал «Отмена» — отличаем от падения ffmpeg.
static TRANSCODE_CANCELLED: std::sync::atomic::AtomicBool =
    std::sync::atomic::AtomicBool::new(false);

/// Убивает текущий транскод, если он идёт. Идемпотентна.
#[tauri::command]
async fn cancel_transcode() -> Result<bool, String> {
    let mut guard = TRANSCODE_CHILD.lock().map_err(|_| "transcode lock poisoned".to_string())?;
    match guard.as_mut() {
        Some(child) => {
            TRANSCODE_CANCELLED.store(true, std::sync::atomic::Ordering::SeqCst);
            let _ = child.kill();
            log::info!("transcode cancelled by user");
            Ok(true)
        }
        None => Ok(false),
    }
}

fn ffmpeg_command() -> Command {
    Command::new(tool_command("ffmpeg"))
}

fn ffprobe_command() -> Command {
    Command::new(tool_command("ffprobe"))
}

/// Путь, который команды принимают от webview: лежит прямо в `temp_dir()`
/// (без `..`) и начинается с одного из наших префиксов. Возвращает путь,
/// собранный заново из temp_dir + имени файла.
fn ensure_transcoder_temp_path(raw: &str) -> Result<std::path::PathBuf, String> {
    use std::path::{Component, Path};

    let path = Path::new(raw);
    if path.components().any(|c| matches!(c, Component::ParentDir)) {
        return Err("Path traversal is not allowed".to_string());
    }
    let file_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or_else(|| "Invalid temp file path".to_string())?;
    if !(file_name.starts_with(TEMP_INPUT_PREFIX) || file_name.starts_with(TEMP_OUTPUT_PREFIX)) {
        return Err("Path is not a transcoder temp file".to_string());
    }
    let parent = path
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .ok_or_else(|| "Invalid temp file path".to_string())?;
    let temp_dir = env::temp_dir();
    // Канонические формы: на macOS /tmp и /var — симлинки на /private/...
    let canon = |p: &Path| p.canonicalize().unwrap_or_else(|_| p.to_path_buf());
    if canon(parent) != canon(&temp_dir) {
        return Err("Path is outside the temp directory".to_string());
    }
    Ok(temp_dir.join(file_name))
}

/// Percent-decode (`%D0%BA` → байты) — имя файла приезжает заголовком IPC,
/// а туда можно только ASCII.
fn percent_decode(raw: &str) -> String {
    let bytes = raw.as_bytes();
    let mut out: Vec<u8> = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let hex = std::str::from_utf8(&bytes[i + 1..i + 3]).ok();
            if let Some(byte) = hex.and_then(|h| u8::from_str_radix(h, 16).ok()) {
                out.push(byte);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).to_string()
}

/// Сохранить файл во временную директорию.
///
/// Тело приходит сырыми байтами (`InvokeBody::Raw`), а не JSON-массивом чисел:
/// раньше фронт гнал `number[]`, то есть 8–10× памяти на файл, а на файлах
/// больше 100 МБ конвертация детерминированно падала с `RangeError` (V37).
/// Имя файла — в заголовке `x-file-name`, percent-encoded.
#[tauri::command]
async fn save_temp_file(request: tauri::ipc::Request<'_>) -> Result<String, String> {
    let file_name = request
        .headers()
        .get("x-file-name")
        .and_then(|v| v.to_str().ok())
        .map(percent_decode)
        .unwrap_or_else(|| "file".to_string());

    let data: &[u8] = match request.body() {
        tauri::ipc::InvokeBody::Raw(bytes) => bytes.as_slice(),
        _ => return Err("save_temp_file expects a raw body".to_string()),
    };

    // Получаем временную директорию через std::env
    let temp_dir = env::temp_dir();
    let file_path = temp_dir.join(format!("{}{}_{}",
        TEMP_INPUT_PREFIX,
        std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)
            .unwrap().as_secs(),
        sanitize_temp_file_name(&file_name)));

    let mut file = fs::File::create(&file_path)
        .map_err(|e| format!("Failed to create temp file: {}", e))?;

    file.write_all(data)
        .map_err(|e| format!("Failed to write temp file: {}", e))?;

    Ok(file_path.to_string_lossy().to_string())
}

/// Дописать кусок к входному временному файлу транскодера: большое видео
/// идёт кусками, а не целиком в памяти. Тело — сырые байты, путь — заголовок
/// `x-file-path` (percent-encoded), только файл, созданный `save_temp_file`.
#[tauri::command]
async fn append_temp_file(request: tauri::ipc::Request<'_>) -> Result<(), String> {
    let raw = request
        .headers()
        .get("x-file-path")
        .and_then(|v| v.to_str().ok())
        .map(percent_decode)
        .ok_or_else(|| "append_temp_file expects x-file-path".to_string())?;
    let path = ensure_transcoder_temp_path(&raw)?;
    let is_input = path
        .file_name()
        .and_then(|n| n.to_str())
        .map(|n| n.starts_with(TEMP_INPUT_PREFIX))
        .unwrap_or(false);
    if !is_input {
        return Err("Path is not a transcoder input file".to_string());
    }
    let data: &[u8] = match request.body() {
        tauri::ipc::InvokeBody::Raw(bytes) => bytes.as_slice(),
        _ => return Err("append_temp_file expects a raw body".to_string()),
    };
    let mut file = fs::OpenOptions::new()
        .append(true)
        .open(&path)
        .map_err(|e| format!("Failed to open temp file: {}", e))?;
    file.write_all(data)
        .map_err(|e| format!("Failed to write temp file: {}", e))
}

/// Удалить временный файл (только наш temp-файл транскодера, см. V17)
#[tauri::command]
async fn delete_temp_file(file_path: String) -> Result<(), String> {
    let path = ensure_transcoder_temp_path(&file_path)?;
    fs::remove_file(&path)
        .map_err(|e| format!("Failed to delete temp file: {}", e))?;
    Ok(())
}

/// Удалить осиротевшие временные файлы транскодера (tauri_video_* / tauri_output_*)
/// старше `max_age_secs` секунд. Сбойный транскод оставляет за собой файлы по 4GB,
/// этот sweep вызывается при старте приложения, чтобы они не копились между сессиями.
fn cleanup_orphaned_temp_files(max_age_secs: u64) {
    let temp_dir = env::temp_dir();
    let entries = match fs::read_dir(&temp_dir) {
        Ok(e) => e,
        Err(_) => return,
    };

    let now = std::time::SystemTime::now();
    let mut removed_count = 0usize;
    let mut removed_bytes = 0u64;

    for entry in entries.flatten() {
        let file_name = entry.file_name();
        let name = file_name.to_string_lossy();
        if !name.starts_with("tauri_video_") && !name.starts_with("tauri_output_") {
            continue;
        }

        let metadata = match entry.metadata() {
            Ok(m) => m,
            Err(_) => continue,
        };
        let modified = match metadata.modified() {
            Ok(t) => t,
            Err(_) => continue,
        };
        let age = match now.duration_since(modified) {
            Ok(d) => d,
            Err(_) => continue, // файл из будущего — пропустим
        };

        if age.as_secs() < max_age_secs {
            continue;
        }

        let size = metadata.len();
        if fs::remove_file(entry.path()).is_ok() {
            removed_count += 1;
            removed_bytes += size;
        }
    }

    if removed_count > 0 {
        log::info!(
            "Cleaned up {} orphaned transcoder temp files ({} bytes)",
            removed_count,
            removed_bytes
        );
    }
}

#[derive(Debug, Serialize, Deserialize)]
struct FfmpegAvailability {
    ffmpeg: bool,
    ffprobe: bool,
    ffmpeg_version: Option<String>,
    /// Есть кодировщик libx264: без него сжатие падает (у Fedora, например,
    /// FFmpeg из основного репозитория собран без x264).
    x264: bool,
}

/// Проверить, доступны ли ffmpeg/ffprobe (модуль или системные) и вернуть
/// версию ffmpeg. Интерфейс по ней решает, предлагать ли скачать модуль, до
/// того, как человек выберет файл и упрётся в «Failed to execute ffprobe».
#[tauri::command]
async fn check_ffmpeg_available() -> Result<FfmpegAvailability, String> {
    let ffmpeg_output = ffmpeg_command().arg("-version").output();
    let ffprobe_output = ffprobe_command().arg("-version").output();
    let x264 = ffmpeg_command()
        .args(["-hide_banner", "-encoders"])
        .output()
        .map(|out| String::from_utf8_lossy(&out.stdout).contains(" libx264 "))
        .unwrap_or(false);

    let ffmpeg_version = ffmpeg_output.as_ref().ok().and_then(|out| {
        if !out.status.success() {
            return None;
        }
        let stdout = String::from_utf8_lossy(&out.stdout);
        // Первая строка ffmpeg -version: "ffmpeg version 6.1.1 Copyright (c) ..."
        stdout.lines().next().map(|s| s.trim().to_string())
    });

    Ok(FfmpegAvailability {
        ffmpeg: ffmpeg_output.map(|o| o.status.success()).unwrap_or(false),
        ffprobe: ffprobe_output.map(|o| o.status.success()).unwrap_or(false),
        ffmpeg_version,
        x264,
    })
}

/// Получить метаданные видео через FFmpeg (используя системный ffmpeg через команду)
#[tauri::command]
async fn get_video_metadata(file_path: String) -> Result<VideoMetadata, String> {
    // Только наш temp-файл (V17): ffprobe не должен читать произвольные пути.
    let file_path = ensure_transcoder_temp_path(&file_path)?
        .to_string_lossy()
        .to_string();

    // Используем ffprobe для получения метаданных (быстрее и надежнее)
    // Получаем все потоки (видео и аудио), чтобы проверить наличие аудио
    let output = ffprobe_command()
        .arg("-v")
        .arg("error")
        .arg("-show_entries")
        .arg("stream=width,height,r_frame_rate,duration,bit_rate,codec_type")
        .arg("-show_entries")
        .arg("format=duration")
        .arg("-of")
        .arg("json")
        .arg(&file_path)
        .output()
        .map_err(|e| format!("Failed to execute ffprobe: {}", e))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("ffprobe error: {}", stderr));
    }

    let json_output = String::from_utf8_lossy(&output.stdout);
    let json: serde_json::Value = serde_json::from_str(&json_output)
        .map_err(|e| format!("Failed to parse ffprobe output: {}", e))?;

    // Парсим метаданные
    let streams_array = json.get("streams")
        .and_then(|s| s.as_array());

    // Находим первый видео поток
    let video_stream = streams_array
        .and_then(|a| a.iter().find(|s| {
            s.get("codec_type")
                .and_then(|t| t.as_str())
                .map(|t| t == "video")
                .unwrap_or(false)
        }));

    let format = json.get("format");

    let (width, height, fps, video_bitrate) = if let Some(stream) = video_stream {
        let width = stream.get("width")
            .and_then(|w| w.as_u64())
            .map(|w| w as u32)
            .unwrap_or(0);

        let height = stream.get("height")
            .and_then(|h| h.as_u64())
            .map(|h| h as u32)
            .unwrap_or(0);

        // Парсим FPS из r_frame_rate (например, "30/1")
        let fps_value = stream.get("r_frame_rate")
            .and_then(|f| f.as_str())
            .and_then(|f| {
                let parts: Vec<&str> = f.split('/').collect();
                if parts.len() == 2 {
                    let num = parts[0].parse::<f64>().ok()?;
                    let den = parts[1].parse::<f64>().ok()?;
                    if den > 0.0 {
                        Some(num / den)
                    } else {
                        None
                    }
                } else {
                    None
                }
            })
            .unwrap_or(30.0);

        let bitrate = stream.get("bit_rate")
            .and_then(|b| b.as_str())
            .and_then(|b| b.parse::<u64>().ok())
            .map(|b| (b / 1000) as u32);

        (width, height, fps_value, bitrate)
    } else {
        (0, 0, 30.0, None)
    };

    // Получаем длительность
    let duration = format
        .and_then(|f| f.get("duration"))
        .and_then(|d| d.as_str())
        .and_then(|d| d.parse::<f64>().ok())
        .unwrap_or(0.0);

    // Проверяем наличие аудио
    let has_audio = json.get("streams")
        .and_then(|s| s.as_array())
        .map(|a| a.iter().any(|s| {
            s.get("codec_type")
                .and_then(|t| t.as_str())
                .map(|t| t == "audio")
                .unwrap_or(false)
        }))
        .unwrap_or(false);

    // Получаем битрейт аудио
    let audio_bitrate = json.get("streams")
        .and_then(|s| s.as_array())
        .and_then(|a| a.iter().find(|s| {
            s.get("codec_type")
                .and_then(|t| t.as_str())
                .map(|t| t == "audio")
                .unwrap_or(false)
        }))
        .and_then(|s| s.get("bit_rate"))
        .and_then(|b| b.as_str())
        .and_then(|b| b.parse::<u64>().ok())
        .map(|b| (b / 1000) as u32);

    Ok(VideoMetadata {
        width,
        height,
        duration,
        fps,
        has_audio,
        video_bitrate,
        audio_bitrate,
        mime_type: None,
    })
}

/// Транскодировать видео через FFmpeg (используя системный ffmpeg)
#[tauri::command]
async fn transcode_video(
    app: tauri::AppHandle,
    input_path: String,
    output_path: String,
    width: u32,
    height: u32,
    video_bitrate: u32,
    audio_bitrate: u32,
    fps: u32,
    has_audio: bool,
    duration: f64, // Длительность видео для расчета прогресса
    codec: Option<String>, // "h264" (default, MP4/AAC) | "vp9" (WebM/Opus)
) -> Result<TranscodeResult, String> {

    let codec = codec.unwrap_or_else(|| "h264".to_string());
    let (extension, format) = match codec.as_str() {
        "vp9" => ("webm", "webm"),
        "h264" => ("mp4", "mp4"),
        other => return Err(format!("Unsupported codec: {}", other)),
    };

    // Вход — только наш temp-файл; выход генерируем сами, путь от webview не
    // принимаем (V17: раньше `ffmpeg -y` перезаписывал любой указанный файл).
    let input_path = ensure_transcoder_temp_path(&input_path)?
        .to_string_lossy()
        .to_string();
    let _ = output_path;
    let output_path = {
        let temp_dir = env::temp_dir();
        temp_dir.join(format!("{}{}.{}",
            TEMP_OUTPUT_PREFIX,
            std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)
                .unwrap().as_secs(),
            extension))
            .to_string_lossy().to_string()
    };

    // Строим команду FFmpeg (путь ищем и вне PATH — см. tool_command, S32)
    let mut ffmpeg_cmd = ffmpeg_command();

    ffmpeg_cmd
        .arg("-i")
        .arg(&input_path)
        .arg("-map")
        .arg("0:v:0") // Явно указываем использовать первый видео поток
        .arg("-b:v")
        .arg(format!("{}k", video_bitrate))
        .arg("-r")
        .arg(format!("{}", fps))
        .arg("-vf")
        .arg(format!("scale={}:{}", width, height))
        .arg("-threads")
        .arg("4");

    if codec == "vp9" {
        ffmpeg_cmd
            .arg("-c:v")
            .arg("libvpx-vp9")
            .arg("-speed")
            .arg("2")
            .arg("-row-mt")
            .arg("1");
    } else {
        // h264 — preset fast как баланс скорость/качество; yuv420p и +faststart нужны для
        // максимальной совместимости (QuickTime, iOS Safari, Twitter, и т.п.)
        ffmpeg_cmd
            .arg("-c:v")
            .arg("libx264")
            .arg("-preset")
            .arg("fast")
            .arg("-pix_fmt")
            .arg("yuv420p")
            .arg("-movflags")
            .arg("+faststart");
    }

    // Обработка аудио
    if has_audio && audio_bitrate > 0 {
        let (audio_codec, sample_rate) = if codec == "vp9" {
            ("libopus", "48000")
        } else {
            ("aac", "44100")
        };
        ffmpeg_cmd
            .arg("-map")
            .arg("0:a:0?") // ? делает поток опциональным — не упадём, если аудио нет
            .arg("-c:a")
            .arg(audio_codec)
            .arg("-b:a")
            .arg(format!("{}k", audio_bitrate))
            .arg("-ar")
            .arg(sample_rate)
            .arg("-ac")
            .arg("2");
    } else {
        ffmpeg_cmd.arg("-an");
    }

    ffmpeg_cmd
        .arg("-f")
        .arg(format)
        .arg("-progress")
        .arg("pipe:1") // Выводим прогресс в stdout
        .arg("-y") // Перезаписать выходной файл
        .arg(&output_path);

    // Отправляем начальный прогресс
    let _ = app.emit("transcode-progress", serde_json::json!({
        "progress": 0.0,
        "currentTime": 0.0,
        "duration": duration
    }));

    // Запускаем FFmpeg с перехватом stdout и stderr для прогресса
    let mut child = ffmpeg_cmd
        .stderr(Stdio::piped()) // stderr для прогресса и ошибок
        .stdout(Stdio::piped()) // stdout для формата progress
        .spawn()
        .map_err(|e| format!("Failed to execute ffmpeg: {}", e))?;

    TRANSCODE_CANCELLED.store(false, std::sync::atomic::Ordering::SeqCst);

    // Отправляем прогресс инициализации (3%)
    let _ = app.emit("transcode-progress", serde_json::json!({
        "progress": 3.0,
        "currentTime": 0.0,
        "duration": duration
    }));

    // Читаем stderr для отслеживания прогресса (FFmpeg выводит frame=... в stderr)
    let app_handle = app.clone();
    let duration_clone = duration;
    let start_time = std::time::Instant::now();
    let encoding_started = Arc::new(Mutex::new(false));

    // Используем канал для синхронизации завершения чтения прогресса
    let (tx, rx) = tokio::sync::oneshot::channel::<f64>();

    // Последние строки stderr — единственный внятный текст ошибки ffmpeg:
    // поток забирает ридер прогресса, поэтому сохраняем хвост здесь (S27).
    let stderr_tail: Arc<Mutex<Vec<String>>> = Arc::new(Mutex::new(Vec::new()));

    if let Some(stderr) = child.stderr.take() {
        let reader = BufReader::new(stderr);
        let encoding_started_clone = encoding_started.clone();
        let stderr_tail_clone = stderr_tail.clone();
        let tx = tx; // Перемещаем tx в замыкание

        tokio::spawn(async move {
            let mut last_progress = 3.0;
            let mut final_progress = 3.0;

            for line in reader.lines() {
                if let Ok(line) = line {
                    {
                        let mut tail = stderr_tail_clone.lock().await;
                        tail.push(line.clone());
                        if tail.len() > 20 {
                            tail.remove(0);
                        }
                    }
                    // Парсим строку вида "frame=  123 fps= 25 q=28.0 size=    1024kB time=00:00:05.00 bitrate=1677.7kbits/s speed=1.2x"
                    if line.contains("time=") && line.contains("frame=") {
                        // Отмечаем, что кодирование началось
                        {
                            let mut started = encoding_started_clone.lock().await;
                            if !*started {
                                *started = true;
                                // Отправляем событие начала кодирования (8%)
                                let _ = app_handle.emit("transcode-progress", serde_json::json!({
                                    "progress": 8.0,
                                    "currentTime": 0.0,
                                    "duration": duration_clone
                                }));
                                last_progress = 8.0;
                            }
                        }

                        if let Some(time_part) = line.split("time=").nth(1) {
                            if let Some(time_str) = time_part.split_whitespace().next() {
                                // Парсим время в формате HH:MM:SS.mmm
                                let time_parts: Vec<&str> = time_str.split(':').collect();
                                if time_parts.len() == 3 {
                                    if let (Ok(hours), Ok(mins), Ok(secs)) = (
                                        time_parts[0].parse::<f64>(),
                                        time_parts[1].parse::<f64>(),
                                        time_parts[2].parse::<f64>()
                                    ) {
                                        let current_time = hours * 3600.0 + mins * 60.0 + secs;

                                        // Вычисляем прогресс: 8% за инициализацию, 92% за кодирование
                                        let encoding_progress = if duration_clone > 0.0 {
                                            (current_time / duration_clone * 92.0).min(92.0).max(0.0)
                                        } else {
                                            0.0
                                        };
                                        let total_progress = 8.0 + encoding_progress;
                                        final_progress = total_progress;

                                        // Отправляем обновление при изменении на 0.3% или больше
                                        if (total_progress - last_progress).abs() >= 0.3 {
                                            last_progress = total_progress;
                                            let _ = app_handle.emit("transcode-progress", serde_json::json!({
                                                "progress": total_progress,
                                                "currentTime": current_time,
                                                "duration": duration_clone
                                            }));
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
            // Сигнализируем, что чтение прогресса завершено
            let _ = tx.send(final_progress);
        });
    }

    // Запускаем таймер для плавного прогресса во время инициализации
    let app_handle_timer = app.clone();
    let duration_timer = duration;
    let start_time_timer = start_time;
    let encoding_started_timer = encoding_started.clone();

    tokio::spawn(async move {
        let mut last_reported = 3.0;
        loop {
            tokio::time::sleep(tokio::time::Duration::from_millis(300)).await;

            // Проверяем, началось ли кодирование
            let started = {
                let guard = encoding_started_timer.lock().await;
                *guard
            };

            if started {
                break; // Кодирование началось, таймер больше не нужен
            }

            // Если прошло больше 1 секунды, постепенно увеличиваем прогресс
            let elapsed = start_time_timer.elapsed().as_secs_f64();
            if elapsed > 1.0 {
                // Плавно увеличиваем прогресс от 3% до 8% за 3 секунды
                let init_progress = 3.0 + ((elapsed - 1.0).min(3.0) / 3.0 * 5.0);
                if (init_progress - last_reported).abs() >= 0.5 {
                    last_reported = init_progress;
                    let _ = app_handle_timer.emit("transcode-progress", serde_json::json!({
                        "progress": init_progress,
                        "currentTime": 0.0,
                        "duration": duration_timer
                    }));
                }
            }

            // Останавливаем таймер через 10 секунд
            if elapsed > 10.0 {
                break;
            }
        }
    });

    // Отдаём процесс под глобальный замок — теперь его может убить
    // `cancel_transcode` (S27). Ждём короткими шагами, а не блокирующим
    // `wait_with_output`, иначе отмене некуда вклиниться.
    {
        let mut guard = TRANSCODE_CHILD.lock().map_err(|_| "transcode lock poisoned".to_string())?;
        *guard = Some(child);
    }

    let status = loop {
        {
            let mut guard =
                TRANSCODE_CHILD.lock().map_err(|_| "transcode lock poisoned".to_string())?;
            let child = match guard.as_mut() {
                Some(c) => c,
                None => break None,
            };
            match child.try_wait() {
                Ok(Some(status)) => {
                    *guard = None;
                    break Some(status);
                }
                Ok(None) => {}
                Err(e) => {
                    *guard = None;
                    return Err(format!("Failed to wait for ffmpeg: {}", e));
                }
            }
        }
        tokio::time::sleep(tokio::time::Duration::from_millis(150)).await;
    };

    let cancelled = TRANSCODE_CANCELLED.swap(false, std::sync::atomic::Ordering::SeqCst);
    if cancelled {
        // Недописанный выход не оставляем в temp — он может весить гигабайты.
        let _ = fs::remove_file(&output_path);
        return Err("transcode_cancelled".to_string());
    }

    let success = status.map(|s| s.success()).unwrap_or(false);
    if !success {
        let tail = {
            let lines = stderr_tail.lock().await;
            lines.join("\n")
        };
        let _ = fs::remove_file(&output_path);
        return Err(format!("FFmpeg error: {}", tail));
    }

    // Ждем завершения чтения прогресса (с таймаутом 1 секунда)
    // Это дает время асинхронной задаче завершить обработку всех строк прогресса
    let final_progress = match tokio::time::timeout(tokio::time::Duration::from_secs(1), rx).await {
        Ok(Ok(progress)) => progress,
        _ => 95.0 // Если таймаут или ошибка, используем 95% как последний известный прогресс
    };

    // Отправляем финальный прогресс (100%) только после завершения чтения
    // Убеждаемся, что прогресс не меньше последнего известного
    let final_progress_value = final_progress.max(95.0).min(100.0);
    let _ = app.emit("transcode-progress", serde_json::json!({
        "progress": final_progress_value,
        "currentTime": duration,
        "duration": duration
    }));

    // Если еще не 100%, отправляем финальный 100%
    if final_progress_value < 100.0 {
        let _ = app.emit("transcode-progress", serde_json::json!({
            "progress": 100.0,
            "currentTime": duration,
            "duration": duration
        }));
    }

    // Получаем информацию о выходном файле
    let metadata = fs::metadata(&output_path)
        .map_err(|e| format!("Failed to get output file metadata: {}", e))?;

    // Получаем длительность из исходного файла
    let input_metadata = get_video_metadata(input_path.clone()).await?;

    Ok(TranscodeResult {
        output_path,
        width,
        height,
        duration: input_metadata.duration,
        file_size: metadata.len(),
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  let mut context = tauri::generate_context!();
  // Tauri otherwise creates this window before setup and panics on failure.
  let config = &mut context.config_mut().app.windows[0];
  config.create = false;
  let compatible = startup::is_compatible(context.config());
  let builder = tauri::Builder::default();
  #[cfg(bastyon_cef)]
  let builder = builder.runtime(startup::chromium(context.config()));
  let application = builder
    // Ссылки `bastyon://…` из системы (V40/deep links). На Windows и Linux ОС
    // запускает ВТОРОЙ экземпляр приложения с URL в argv, поэтому
    // single-instance с фичей `deep-link` обязателен: он передаёт ссылку уже
    // запущенному окну и закрывает дубль. Регистрируем его первым — так
    // требует плагин.
    // Повторный запуск возвращает окно, даже спрятанное крестиком.
    .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
      main_window::show(app);
    }))
    .plugin(tauri_plugin_deep_link::init())
    // Автозапуск при входе в систему: включается из настроек, состоянием
    // владеет ОС (LaunchAgent на macOS, реестр на Windows, .desktop на Linux).
    .plugin(tauri_plugin_autostart::init(
      tauri_plugin_autostart::MacosLauncher::LaunchAgent,
      None,
    ))
    // Окно открывается там же и такого же размера, каким его оставили.
    // Полноэкранный режим и видимость сознательно НЕ восстанавливаем: выход
    // из приложения в фуллскрине не должен запирать в нём следующий запуск.
    .plugin(
      tauri_plugin_window_state::Builder::default()
        .with_state_flags(
          tauri_plugin_window_state::StateFlags::SIZE
            | tauri_plugin_window_state::StateFlags::POSITION
            | tauri_plugin_window_state::StateFlags::MAXIMIZED,
        )
        .build(),
    )
    // Внешние ссылки: без opener-плагина `window.open(_, '_blank')` и
    // `<a target="_blank">` в WKWebView/webkitgtk — no-op (wry возвращает nil,
    // навигация отменяется). Фронт зовёт его через `helpers/common/open-external`
    // (V40).
    .plugin(tauri_plugin_opener::init())
    // Брошенный на окно файл не открывается вместо приложения.
    .plugin(main_window::file_drop_guard())
    // Обновление изнутри приложения: latest.json релиза, подпись minisign,
    // установка поверх и перезапуск (use-app-update на фронте).
    .plugin(tauri_plugin_updater::Builder::new().build())
    .plugin(tauri_plugin_process::init())
    .plugin(tauri_plugin_dialog::init())
    .plugin(tauri_plugin_fs::init())
    .plugin(tauri_plugin_http::init())
    .plugin(
      tauri_plugin_global_shortcut::Builder::new()
        .with_handler(|app, shortcut, event| {
          #[cfg(target_os = "macos")]
          let cmd_r_shortcut = Shortcut::new(Some(Modifiers::SUPER), Code::KeyR);
          #[cfg(not(target_os = "macos"))]
          let cmd_r_shortcut = Shortcut::new(Some(Modifiers::CONTROL), Code::KeyR);

          #[cfg(any(debug_assertions, feature = "devtools"))]
          let f12_shortcut = Shortcut::new(None, Code::F12);
          #[cfg(any(debug_assertions, feature = "devtools"))]
          let ctrl_shift_i = Shortcut::new(
            Some(Modifiers::CONTROL | Modifiers::SHIFT),
            Code::KeyI,
          );

          if event.state() == ShortcutState::Pressed {
            if shortcut == &cmd_r_shortcut {
              if let Some(window) = app.get_webview_window("main") {
                let _ = window.eval("window.location.reload()");
              } else if let Some(window) = app.webview_windows().values().next() {
                let _ = window.eval("window.location.reload()");
              }
            }
            // F12 / Ctrl+Shift+I — DevTools. Только там, где инспектор вообще
            // собран (debug или фича `devtools`): в обычном release хоткеи не
            // регистрируются (см. setup), а open_devtools там не существует.
            #[cfg(any(debug_assertions, feature = "devtools"))]
            if shortcut == &f12_shortcut || shortcut == &ctrl_shift_i {
              if let Some(window) = app.get_webview_window("main") {
                window.open_devtools();
              } else if let Some(window) = app.webview_windows().values().next() {
                window.open_devtools();
              }
            }
          }
        })
        .build(),
    )
    .invoke_handler(tauri::generate_handler![
      save_temp_file,
      append_temp_file,
      delete_temp_file,
      get_video_metadata,
      transcode_video,
      cancel_transcode,
      check_ffmpeg_available,
      ffmpeg::ffmpeg_module_status,
      ffmpeg::ffmpeg_module_install,
      ffmpeg::ffmpeg_module_cancel_install,
      ffmpeg::ffmpeg_module_remove,
      tor::tor_confirm_route,
      tor::tor_status,
      tor::tor_installed,
      tor::installer::tor_import_bundle,
      tor::tor_uninstall,
      tor::tor_start,
      tor::tor_stop,
      tor::tor_fetch,
      tor::tor_prepare,
      tor::tor_cancel,
      tor::tor_write_chunk,
      tor::tor_read_chunk,
      tor::tor_set_bridges,
      tor::tor_request_bridges,
      tor::tor_ws_connect,
      tor::tor_ws_send,
      tor::tor_ws_close,
      node_link::node_fetch,
      node_link::node_ws_connect,
      node_link::node_ws_send,
      node_link::node_ws_close,
      ipfs::ipfs_status,
      ipfs::lan::ipfs_check_share,
      ipfs::ipfs_ensure,
      ipfs::ipfs_cancel_install,
      ipfs::ipfs_stop,
      ipfs::ipfs_uninstall,
      ipfs::ipfs_pick_files,
      ipfs::ipfs_publish,
      ipfs::ipfs_seed,
      ipfs::ipfs_save_encrypted,
      ipfs::ipfs_save,
      ipfs::ipfs_cancel_save,
      ipfs::ipfs_open_viewer,
      ipfs::ipfs_viewer_status,
      ipfs::ipfs_viewer_close,
      ipfs::ipfs_pin_service_set,
      ipfs::ipfs_pin_service_status,
      ipfs::ipfs_pin_service_clear,
      ipfs::ipfs_pin_remote,
      ipfs::shares::ipfs_shares,
      ipfs::shares::ipfs_unshare,
      ipfs::shares::ipfs_forget_account,
      ipfs::shares::ipfs_share_status,
      ipfs::sink::ipfs_sink_open,
      ipfs::sink::ipfs_sink_write,
      ipfs::sink::ipfs_sink_close,
      ipfs::sink::ipfs_sink_abort,
      ipfs::names::ipfs_name_put,
      tray::tray_set_labels,
      app_badge::app_badge_set,
      app_menu::app_menu_set_labels,
      desktop_prefs::desktop_prefs_get,
      desktop_prefs::desktop_prefs_set,
      asr::asr_status,
      asr::asr_install,
      asr::asr_cancel_install,
      asr::asr_remove,
      asr::asr_start,
      asr::asr_stop,
      asr::asr_cancel,
      asr::asr_open_mic_settings,
      system_info::system_info,
      tor::update::install_signed_update,
      mesh::mesh_module_status,
      mesh::mesh_module_install,
      mesh::mesh_module_cancel_install,
      mesh::mesh_module_remove,
      mesh::commands::radio_serial_ports,
      mesh::commands::radio_serial_open,
      mesh::commands::radio_tcp_open,
      mesh::commands::radio_write,
      mesh::commands::radio_close,
      mesh::commands::radio_ble_scan,
      mesh::commands::radio_ble_connect,
      mesh::commands::radio_ble_subscribe,
      mesh::commands::radio_ble_write,
      mesh::commands::radio_ble_read,
      mesh::commands::rns_start,
      mesh::commands::rns_stop,
      mesh::commands::rns_status,
      mesh::commands::rns_announce,
      mesh::commands::rns_paths,
      mesh::commands::rns_learn,
      mesh::commands::rns_send,
      mesh::commands::rns_request_path,
      mesh::commands::rns_set_propagation_node,
      mesh::commands::rns_sync_confirmed,
      mesh::commands::rns_stored,
      mesh::commands::rns_page,
      mesh::commands::rns_download,
      mesh::commands::rns_nomad,
      mesh::commands::rns_paper,
      mesh::commands::rns_ingest,
      storage::storage_usage,
      storage::storage_set_limits,
      storage::storage_clear,
      offline::offline_list,
      offline::offline_enqueue,
      offline::offline_pause,
      offline::offline_resume,
      offline::offline_remove,
      offline::offline_patch_meta,
      offline::offline_usage,
      offline::offline_clear,
      offline::offline_location,
      offline::offline_move,
    ])
    // Скачанные ролики: плеер и картинки берут их по id (offline/protocol.rs).
    .register_asynchronous_uri_scheme_protocol(offline::protocol::SCHEME, offline::handle_protocol)
    // Картинки при включённом Tor: окно само мимо Tor не ходит (tor::media).
    .register_asynchronous_uri_scheme_protocol(tor::media::SCHEME, tor::media::handle_protocol)
    .setup(move |app| {
      if let Err(error) = startup::open_window(app, compatible) {
        startup::failed(compatible, &error);
        std::process::exit(1);
      }
      #[cfg(debug_assertions)]
      {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;

        // Получаем окно и настраиваем его размер равным размеру экрана
        // Пробуем получить окно по имени "main", если не найдено - берем первое доступное
        let window = if let Some(w) = app.get_webview_window("main") {
          Some(w)
        } else {
          app.webview_windows().values().next().cloned()
        };

        if let Some(window) = window {
          // Раскрываем окно во весь доступный экран (учитывая dock/menu bar).
          // Раньше использовали monitor.size() как LogicalSize, но это физические
          // пиксели — на retina-экранах окно становилось вдвое больше нужного.
          let _ = window.maximize();

          // Открываем dev tools автоматически в режиме разработки
          #[cfg(not(bastyon_cef))]
          window.open_devtools();

          // Устанавливаем масштаб 120% для dev tools и всего окна
          // Zoom level 1.2 = 120%
          let _ = window.set_zoom(1.2);

          // Регистрируем глобальный шорткат Cmd+R (Mac) / Ctrl+R (Windows/Linux) для обновления страницы
          #[cfg(target_os = "macos")]
          let cmd_r_shortcut = Shortcut::new(Some(Modifiers::SUPER), Code::KeyR);
          #[cfg(not(target_os = "macos"))]
          let cmd_r_shortcut = Shortcut::new(Some(Modifiers::CONTROL), Code::KeyR);
          let _ = app.handle().global_shortcut().register(cmd_r_shortcut);
        }
      }
      #[cfg(not(debug_assertions))]
      {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }

      // F12 и Ctrl+Shift+I — открыть DevTools. Хоткеи плагина global-shortcut
      // ОС-глобальные: в release они перехватывали F12/Ctrl+Shift+I у всех
      // приложений и открывали инспектор Bastyon из любого окна (аудит V19).
      // Поэтому только в debug или в сборке с фичей `devtools`
      // (`tauri build -- --features devtools`) — для отладки пустого экрана.
      #[cfg(any(debug_assertions, feature = "devtools"))]
      {
        let f12 = Shortcut::new(None, Code::F12);
        let ctrl_shift_i = Shortcut::new(
          Some(Modifiers::CONTROL | Modifiers::SHIFT),
          Code::KeyI,
        );
        let _ = app.handle().global_shortcut().register(f12);
        let _ = app.handle().global_shortcut().register(ctrl_shift_i);
      }

      // Флаг для фронтенда (кнопка загрузки видео и др.) — и в debug, и в release
      let app_handle = app.handle().clone();
      std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(2));
        if let Some(w) = app_handle.get_webview_window("main") {
          #[cfg(bastyon_cef)]
          startup::resume_initial_load(&w);
          let _ = w.eval("console.log('[Tauri] URL:', location.href, '| HTML length:', document.documentElement.outerHTML.length); window.__TAURI_APP_READY__ = true;");
        } else if let Some(w) = app_handle.webview_windows().values().next() {
          let _ = w.eval("console.log('[Tauri] URL:', location.href, '| HTML length:', document.documentElement.outerHTML.length); window.__TAURI_APP_READY__ = true;");
        }
      });

      // Tor manager — initialise app state holder.
      tor::init(app.handle()).map_err(|e| e.to_string())?;

      // Пределы кэшей — до IPFS: предел Kubo попадает в его конфиг при запуске ноды.
      storage::init(app.handle()).map_err(|e| e.to_string())?;

      // Скачанные ролики — после Tor: под Tor качаются только через него.
      offline::init(app.handle()).map_err(|e| e.to_string())?;

      // IPFS manager — initialise app state holder (Kubo module lifecycle).
      ipfs::init(app.handle()).map_err(|e| e.to_string())?;

      // Голосовой ввод: модели в данных приложения, распознавание на устройстве.
      asr::init(app.handle()).map_err(|e| e.to_string())?;

      // Модуль сжатия видео: FFmpeg, скачанный по просьбе пользователя.
      ffmpeg::init(app.handle()).map_err(|e| e.to_string())?;

      // Mesh-сети: модуль с радио и узлом Reticulum, скачанный по просьбе
      // пользователя, — запускается, когда mesh нужен.
      mesh::init(app.handle()).map_err(|e| e.to_string())?;

      // Крестик и значок в строке меню — настройки до трея: значок macOS по ним.
      if let Err(e) = desktop_prefs::init(app.handle()) {
        log::warn!("desktop prefs: {e}");
      }

      // Строка меню macOS: до подписей от интерфейса — с прошлого запуска.
      if let Err(e) = app_menu::init(app.handle()) {
        log::warn!("app menu: {e}");
      }

      // Счётчик непрочитанных на значке — до трея: трей берёт из него число.
      app_badge::init(app.handle());

      // Значок в трее (Windows, Linux) или в строке меню (macOS, по настройке).
      // Не вышло — работаем без него.
      if let Err(e) = tray::init(app.handle()) {
        log::warn!("tray: {e}");
      }

      // Автозапуск на Windows — путь к exe в реестре. Обновление переносит
      // приложение из Program Files (MSI) в папку пользователя (NSIS), и
      // прежний путь ведёт в пустоту: включённый автозапуск переписываем на
      // этот exe. Выключенный в «Диспетчере задач» не трогаем.
      #[cfg(windows)]
      {
        use tauri_plugin_autostart::ManagerExt;
        let autostart = app.autolaunch();
        if autostart.is_enabled().unwrap_or(false) {
          if let Err(e) = autostart.enable() {
            log::warn!("autostart: {e}");
          }
        }
      }

      // Подбираем осиротевшие temp-файлы транскодера в фоне, чтобы упавшие
      // транскоды не накапливали гигабайты между запусками. Второго экземпляра
      // нет (single-instance), так что чужих файлов здесь нет — берём все,
      // кроме созданных в последнюю минуту. Раньше брали только старше суток,
      // и несколько сбоев за день оставляли в temp по копии ролика.
      std::thread::spawn(|| {
        cleanup_orphaned_temp_files(60);
      });

      Ok(())
    })
    // Крестик прячет главное окно, а не завершает приложение.
    .on_window_event(main_window::on_window_event)
    .build(context)
    .unwrap_or_else(|error| {
      startup::failed(compatible, &error);
      std::process::exit(1);
    });
  application.run(|app_handle, event| {
    // Значок в Dock: окно спрятано крестиком — вернуть его.
    #[cfg(target_os = "macos")]
    if let RunEvent::Reopen {
      has_visible_windows: false,
      ..
    } = event
    {
      main_window::show(app_handle);
    }
    // Выход через Cmd+Q или «Завершить» в Dock на macOS приходит одним
    // `Exit`, без `ExitRequested`, и узел Kubo после такого выхода оставался
    // работать сиротой. Гасим дочерние процессы на любом из двух,
    // один раз.
    if matches!(event, RunEvent::ExitRequested { .. } | RunEvent::Exit) {
      shutdown_children_once(app_handle);
    }
  });
}

/// Перед установщиком обновления на Windows. Плагин updater запускает его и
/// сразу завершает процесс (`std::process::exit`) — мимо `RunEvent::Exit`, и
/// Kubo, модуль mesh и микрофон оставались бы работать без хозяина. На macOS
/// и Linux установка процесс не завершает, выходит `relaunch` — обычным путём.
fn prepare_update_exit(app: tauri::AppHandle) {
  #[cfg(windows)]
  shutdown_children_once(&app);
  #[cfg(not(windows))]
  let _ = app;
}

fn shutdown_children_once(app_handle: &tauri::AppHandle) {
  static SHUT_DOWN: std::sync::Once = std::sync::Once::new();
  SHUT_DOWN.call_once(|| shutdown_children(app_handle));
}

/// Best-effort синхронная остановка всего, что приложение запустило: в
/// обработчике выхода нет tokio-рантайма.
fn shutdown_children(app_handle: &tauri::AppHandle) {
  // Best-effort synchronous shutdown of the tor child process so we don't
  // leave an orphaned `tor` binary after the app window closes.
  if let Some(mgr) = app_handle.try_state::<tor::TorManager>() {
    if let Ok(mut guard) = mgr.child.lock() {
      if let Some(mut child) = guard.take() {
        let _ = tor::process::kill(&mut child);
      }
    }
  }
  // Same for the IPFS (Kubo) daemon — don't leave an orphan holding the
  // repo lock and gateway port after the app exits. Covers an attached
  // (adopted) daemon too, which `child.kill()` alone would never see.
  if let Some(mgr) = app_handle.try_state::<ipfs::IpfsManager>() {
    ipfs::shutdown_on_exit(&mgr);
  }
  // Микрофон не должен оставаться открытым после выхода.
  if let Some(mgr) = app_handle.try_state::<asr::AsrManager>() {
    asr::shutdown_on_exit(&mgr);
  }
  // Модуль mesh-сетей: отпускает порты и Bluetooth, узел Reticulum закрывает
  // интерфейсы и сохраняет известные адреса.
  if let Some(mgr) = app_handle.try_state::<mesh::MeshManager>() {
    mesh::shutdown_on_exit(&mgr);
  }
}

#[cfg(test)]
mod temp_path_tests {
    use super::*;

    #[test]
    fn accepts_only_our_files_inside_temp_dir() {
        let temp = env::temp_dir();
        let ok = temp.join("tauri_video_1_clip.mp4");
        assert_eq!(
            ensure_transcoder_temp_path(&ok.to_string_lossy()).unwrap(),
            temp.join("tauri_video_1_clip.mp4")
        );
        let out = temp.join("tauri_output_2.webm");
        assert!(ensure_transcoder_temp_path(&out.to_string_lossy()).is_ok());
    }

    #[test]
    fn rejects_foreign_paths_traversal_and_other_names() {
        let temp = env::temp_dir();
        // чужая директория
        assert!(ensure_transcoder_temp_path("/etc/tauri_video_1_x").is_err());
        // обход через ..
        let traversal = temp.join("tauri_video_1_a").join("..").join("tauri_video_1_b");
        assert!(ensure_transcoder_temp_path(&traversal.to_string_lossy()).is_err());
        // не наш префикс (любой другой файл в temp)
        let other = temp.join("passwd");
        assert!(ensure_transcoder_temp_path(&other.to_string_lossy()).is_err());
        // голое имя без директории
        assert!(ensure_transcoder_temp_path("tauri_video_1_x").is_err());
    }

    #[test]
    fn decodes_percent_encoded_file_names() {
        // Имя файла едет заголовком IPC — туда можно только ASCII (V37).
        assert_eq!(percent_decode("clip.mp4"), "clip.mp4");
        assert_eq!(percent_decode("%D0%B2%D0%B8%D0%B4%D0%B5%D0%BE.mp4"), "видео.mp4");
        assert_eq!(percent_decode("my%20clip.mp4"), "my clip.mp4");
        // Битые escape-последовательности не должны ломать имя.
        assert_eq!(percent_decode("a%zz%2"), "a%zz%2");
    }

    #[test]
    fn tool_command_falls_back_to_bare_name() {
        // Несуществующий бинарь: ни PATH, ни известные каталоги не дадут пути,
        // возвращаем имя как есть — ошибку покажет сам Command (S32).
        assert_eq!(tool_command("definitely-not-a-real-binary-xyz"), "definitely-not-a-real-binary-xyz");
    }

    #[test]
    fn sanitizes_upload_file_names() {
        assert_eq!(sanitize_temp_file_name("../../etc/passwd"), "passwd");
        assert_eq!(sanitize_temp_file_name("my clip (1).mp4"), "my_clip__1_.mp4");
        assert_eq!(sanitize_temp_file_name(""), "file");
        assert_eq!(sanitize_temp_file_name(".."), "file");
    }
}

/// Свои команды закрыты ACL (AppManifest в build.rs): разрешения на них есть
/// только у главного окна и только для страниц самого приложения. Окна
/// просмотрщика IPFS (`ipfs-*`) показывают чужие сайты — им нельзя ничего.
#[cfg(test)]
mod acl_tests {
    use std::collections::BTreeSet;
    use tauri::ipc::{CallbackFn, InvokeBody};
    use tauri::test::{get_ipc_response, mock_builder, MockRuntime, INVOKE_KEY};
    use tauri::webview::InvokeRequest;
    use tauri::{Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

    /// Адрес страниц самого приложения.
    const APP_PAGE: &str = if cfg!(any(windows, target_os = "android")) {
        "http://tauri.localhost/"
    } else {
        "tauri://localhost/"
    };
    /// Сайт из IPFS, открытый в просмотрщике.
    const FOREIGN_SITE: &str =
        "http://127.0.0.1:8080/ipfs/bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi/";

    fn call(window: &WebviewWindow<MockRuntime>, page: &str) -> Result<(), serde_json::Value> {
        get_ipc_response(
            window,
            InvokeRequest {
                // Сама команда всегда отвечает Ok: ошибка — это отказ ACL.
                cmd: "check_ffmpeg_available".into(),
                callback: CallbackFn(0),
                error: CallbackFn(1),
                url: page.parse().unwrap(),
                body: InvokeBody::default(),
                headers: Default::default(),
                invoke_key: INVOKE_KEY.to_string(),
            },
        )
        .map(|_| ())
    }

    #[test]
    fn only_the_main_window_may_call_app_commands() {
        let app = mock_builder()
            .invoke_handler(tauri::generate_handler![super::check_ffmpeg_available])
            // test = true: без второй копии Info.plist (она уже вшита run()).
            .build(tauri::generate_context!(test = true))
            .unwrap();
        let main = app.get_webview_window("main").unwrap_or_else(|| {
            WebviewWindowBuilder::new(&app, "main", WebviewUrl::default()).build().unwrap()
        });
        let viewer = WebviewWindowBuilder::new(
            &app,
            "ipfs-viewer-1",
            WebviewUrl::External(FOREIGN_SITE.parse().unwrap()),
        )
        .build()
        .unwrap();

        assert_eq!(call(&main, APP_PAGE), Ok(()));
        // Главное окно, которое увели на чужой сайт.
        assert!(call(&main, FOREIGN_SITE).is_err());
        assert!(call(&viewer, FOREIGN_SITE).is_err());
        // Даже если чужой сайт примут за само приложение (как в
        // GHSA-7gmj-67g7-phm9), у окна просмотрщика нет разрешений.
        assert!(call(&viewer, APP_PAGE).is_err());
    }

    fn between<'a>(text: &'a str, start: &str, end: &str) -> &'a str {
        let from = text.find(start).expect(start) + start.len();
        let to = from + text[from..].find(end).expect(end);
        &text[from..to]
    }

    fn quoted(text: &str) -> BTreeSet<String> {
        text.split('"').skip(1).step_by(2).map(str::to_string).collect()
    }

    /// Команда, которую забыли внести в манифест или выдать окну, в приложении
    /// просто перестала бы работать: ACL её отклонит.
    #[test]
    fn every_registered_command_is_declared_and_granted() {
        let registered: BTreeSet<String> =
            between(include_str!("lib.rs"), ".invoke_handler(tauri::generate_handler![", "]")
                .split(',')
                .filter_map(|path| path.trim().rsplit("::").next())
                .filter(|name| !name.is_empty())
                .map(str::to_string)
                .collect();
        let declared = quoted(between(include_str!("../build.rs"), "&[&str] = &[", "];"));
        let granted = quoted(between(
            include_str!("../permissions/app-commands.toml"),
            "permissions = [",
            "]",
        ));

        // Список прочитан целиком: первая и последняя команды на месте.
        assert!(registered.contains("save_temp_file") && registered.contains("tray_set_labels"));
        assert_eq!(declared, registered, "build.rs: COMMANDS");
        let expected: BTreeSet<String> =
            registered.iter().map(|c| format!("allow-{}", c.replace('_', "-"))).collect();
        assert_eq!(granted, expected, "permissions/app-commands.toml");
    }
}
