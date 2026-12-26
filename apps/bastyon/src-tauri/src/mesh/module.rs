//! Файл модуля mesh-сетей: скачать, проверить, распаковать, удалить.
//!
//! Модуль собирается в релизе вместе с приложением (джоба `desktop` в
//! release.yml) и лежит в том же релизе: `_bastyon-mesh-<платформа>.gz`
//! (до 0.13.4 — без `_`; служебные файлы релиза с `_` уходят в конец списка).
//! Размер и SHA-256 архива сборка приложения получает из той же джобы
//! (`BASTYON_MESH_MODULE_SHA256`, `BASTYON_MESH_MODULE_SIZE`) и вшивает в
//! себя: скачанная программа — канал исполнения чужого кода, и подменённый
//! файл не пройдёт, откуда бы ни пришёл. Под Tor — только через Tor.
//!
//! Модуль своей версии приложения: после обновления приложения прежний
//! работает, пока в фоне не скачается новый (`stage`), а встаёт новый
//! при следующем запуске модуля. Сборка без закреплённого хэша (своя,
//! отладочная) модуль не скачивает: она берёт программу из
//! `BASTYON_MESH_MODULE` или, в debug, собранную рядом
//! (`cargo build -p bastyon-mesh`).

mod activation;

use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use tokio::sync::watch;

use crate::fetch::{fetch_pinned, FetchError, Pinned};

const REPO: &str = "Vakutaghin/bastyon-nextgen";

/// Закреплённый архив модуля этой сборки: размер и SHA-256 `.gz`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Pin {
    pub sha256: &'static str,
    pub size: u64,
}

fn parse_pin(sha256: Option<&'static str>, size: Option<&'static str>) -> Option<Pin> {
    let sha256 = sha256?.trim();
    let size = size?.trim().parse::<u64>().ok()?;
    let valid = sha256.len() == 64 && sha256.chars().all(|c| c.is_ascii_hexdigit());
    (valid && size > 0).then_some(Pin { sha256, size })
}

pub fn pin() -> Option<Pin> {
    parse_pin(
        option_env!("BASTYON_MESH_MODULE_SHA256"),
        option_env!("BASTYON_MESH_MODULE_SIZE"),
    )
}

/// Платформа в имени архива — те же ключи, что у обновлений (latest.json).
pub fn platform_key(os: &str, arch: &str) -> Option<&'static str> {
    match (os, arch) {
        ("macos", "aarch64") => Some("darwin-aarch64"),
        ("macos", "x86_64") => Some("darwin-x86_64"),
        ("linux", "x86_64") => Some("linux-x86_64"),
        ("linux", "aarch64") => Some("linux-aarch64"),
        ("windows", "x86_64") => Some("windows-x86_64"),
        _ => None,
    }
}

fn current_key() -> Option<&'static str> {
    platform_key(std::env::consts::OS, std::env::consts::ARCH)
}

pub fn archive_name(key: &str) -> String {
    format!("_bastyon-mesh-{key}.gz")
}

/// Архив лежит в релизе той версии приложения, которой он собран.
pub fn archive_url(version: &str, key: &str) -> String {
    format!(
        "https://github.com/{REPO}/releases/download/v{version}/{}",
        archive_name(key)
    )
}

/// Что установлено: версия приложения, с которой пришёл модуль, и хэш архива.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Marker {
    pub version: String,
    pub sha256: String,
}

#[derive(Clone)]
pub struct ModulePaths {
    dir: PathBuf,
}

impl ModulePaths {
    pub fn new(dir: PathBuf) -> Self {
        Self { dir }
    }

    pub fn dir(&self) -> &Path {
        &self.dir
    }

    pub fn binary(&self) -> PathBuf {
        self.dir.join(if cfg!(windows) {
            "bastyon-mesh.exe"
        } else {
            "bastyon-mesh"
        })
    }

    fn marker(&self) -> PathBuf {
        self.dir.join("install.json")
    }

    /// Скачанное обновление: архив и его хэш ждут следующего запуска модуля.
    fn staged(&self) -> PathBuf {
        self.dir.join("update.gz")
    }

    fn staged_marker(&self) -> PathBuf {
        self.dir.join("update.json")
    }

    fn read_marker(path: &Path) -> Option<Marker> {
        let raw = std::fs::read_to_string(path).ok()?;
        serde_json::from_str(&raw).ok()
    }

    /// Программа на месте и маркер. Маркер пишется последним: программа,
    /// распакованная наполовину перед падением, без него готовой не считается.
    pub fn installed(&self) -> Option<Marker> {
        let marker = Self::read_marker(&self.marker())?;
        self.binary().is_file().then_some(marker)
    }

    /// Обновление скачано и ждёт: его хэш совпадает с закреплённым.
    pub fn staged_for(&self, pin: &Pin) -> bool {
        Self::read_marker(&self.staged_marker()).is_some_and(|m| m.sha256 == pin.sha256)
            && self.staged().is_file()
    }

    /// Убрать модуль: сначала маркер — без него остаток не считается модулем.
    pub fn remove(&self) -> std::io::Result<()> {
        self.recover()?;
        for path in [self.marker(), self.staged_marker(), self.staged()] {
            if path.exists() {
                std::fs::remove_file(path)?;
            }
        }
        let binary = self.binary();
        if binary.exists() {
            std::fs::remove_file(&binary)?;
        }
        let _ = std::fs::remove_file(binary.with_extension("old"));
        Ok(())
    }

    /// Недокачанное и недораспакованное с прошлого запуска.
    pub fn clean_leftovers(&self) {
        let Ok(entries) = std::fs::read_dir(&self.dir) else {
            return;
        };
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            if name.ends_with(".part")
                || name.ends_with(".unpack")
                || name.starts_with("bastyon-mesh-")
            {
                let _ = std::fs::remove_file(entry.path());
            }
        }
    }
}

/// Модуль этой сборки: что качать и куда. None — сборка без закреплённого
/// модуля или платформа, для которой его нет.
pub fn downloadable() -> Option<(Pin, &'static str)> {
    Some((pin()?, current_key()?))
}

/// Скачать архив модуля в `dest` с проверкой размера и хэша.
async fn download(
    client: &reqwest::Client,
    pin: &Pin,
    url: &str,
    dest: &Path,
    cancel: &mut watch::Receiver<bool>,
    on_progress: impl FnMut(u64, u64),
) -> Result<Marker, String> {
    let name = "bastyon-mesh.gz";
    let version = env!("CARGO_PKG_VERSION");
    let pinned = Pinned {
        name,
        sha256: pin.sha256,
        size: pin.size,
    };
    match fetch_pinned(client, url, &pinned, dest, cancel, on_progress).await {
        Ok(()) => Ok(Marker {
            version: version.to_string(),
            sha256: pin.sha256.to_string(),
        }),
        Err(FetchError::Cancelled) => Err(FetchError::Cancelled.to_string()),
        Err(e) => Err(e.to_string()),
    }
}

/// Скачать архив модуля этой сборки про запас (`update.gz`). Ставят его
/// `prepare` и `commit`: при установке — сразу, при обновлении в фоне — при
/// следующем запуске модуля, не прерывая работающий.
pub async fn stage(
    client: &reqwest::Client,
    paths: &ModulePaths,
    cancel: &mut watch::Receiver<bool>,
    on_progress: impl FnMut(u64, u64),
) -> Result<(), String> {
    let (pin, key) = downloadable().ok_or_else(|| "unsupported_platform".to_string())?;
    let url = archive_url(env!("CARGO_PKG_VERSION"), key);
    stage_from(client, paths, &pin, &url, cancel, on_progress).await
}

async fn stage_from(
    client: &reqwest::Client,
    paths: &ModulePaths,
    pin: &Pin,
    url: &str,
    cancel: &mut watch::Receiver<bool>,
    on_progress: impl FnMut(u64, u64),
) -> Result<(), String> {
    if paths.staged_for(pin) {
        return Ok(());
    }
    std::fs::create_dir_all(paths.dir()).map_err(|e| format!("install_failed: {e}"))?;
    let marker = download(client, pin, url, &paths.staged(), cancel, on_progress).await?;
    let body = serde_json::to_string(&marker).map_err(|e| format!("install_failed: {e}"))?;
    let part = paths.dir().join("marker.part");
    std::fs::write(&part, body)
        .and_then(|_| std::fs::rename(part, paths.staged_marker()))
        .map_err(|e| format!("install_failed: {e}"))
}

#[cfg(test)]
mod tests;
