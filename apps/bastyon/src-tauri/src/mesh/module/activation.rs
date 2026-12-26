//! Только проверенный архив текущей сборки допускается к пробному запуску.
//! Старый процесс можно остановить после проверки, перед commit.
use super::{Marker, ModulePaths, Pin};
use crate::mesh::host::Proc;
use sha2::{Digest, Sha256};
use std::fs;
use std::io::{self, Read};
use std::path::{Path, PathBuf};
use std::time::Duration;

fn remove_if_present(path: &Path) -> io::Result<()> {
    match fs::remove_file(path) {
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(()),
        result => result,
    }
}

impl ModulePaths {
    fn candidate(&self) -> PathBuf {
        self.binary().with_extension(if cfg!(windows) {
            "unpack.exe"
        } else {
            "unpack"
        })
    }

    fn pending(&self) -> PathBuf {
        self.dir.join("install.pending")
    }

    /// install.pending переименовывается в install.json последним.
    /// Пока он на месте, install.json относится к старому файлу.
    pub fn recover(&self) -> io::Result<()> {
        let old = self.binary().with_extension("old");
        if self.pending().is_file() {
            if old.is_file() {
                fs::rename(&old, self.binary())?;
            } else if !self.marker().is_file() {
                remove_if_present(&self.binary())?;
            }
            fs::remove_file(self.pending())?;
        }
        // Windows может еще держать старый файл. Это не мешает запуску
        // уже установленной версии. Перед новой установкой проверяем строго.
        let _ = remove_if_present(&self.candidate());
        let _ = remove_if_present(&old);
        Ok(())
    }

    fn extract(&self, archive: &[u8]) -> io::Result<()> {
        let candidate = self.candidate();
        let mut decoder = flate2::read::GzDecoder::new(archive);
        let mut out = fs::File::create_new(&candidate)?;
        io::copy(&mut decoder, &mut out)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            out.set_permissions(fs::Permissions::from_mode(0o755))?;
        }
        Ok(())
    }

    fn discard_staged(&self) {
        let _ = fs::remove_file(self.staged_marker());
        let _ = fs::remove_file(self.staged());
    }

    pub fn cancel_prepared(&self) -> io::Result<()> {
        self.discard_staged();
        remove_if_present(&self.candidate())
    }

    /// Проверяем и распаковываем одни и те же байты, даже если update.gz
    /// заменят в промежутке. Проверка не открывает радио или профиль узла.
    pub async fn prepare(&self, pin: &Pin) -> Result<Option<Marker>, String> {
        let Some(marker) =
            Self::read_marker(&self.staged_marker()).filter(|m| m.sha256 == pin.sha256)
        else {
            return Ok(None);
        };
        self.recover().map_err(install_error)?;
        remove_if_present(&self.binary().with_extension("old")).map_err(install_error)?;
        let bytes = fs::File::open(self.staged())
            .and_then(|file| {
                let mut bytes = Vec::new();
                file.take(pin.size.saturating_add(1))
                    .read_to_end(&mut bytes)?;
                Ok(bytes)
            })
            .map_err(install_error)?;
        if bytes.len() as u64 != pin.size || hex::encode(Sha256::digest(&bytes)) != pin.sha256 {
            self.discard_staged();
            return Err("hash_mismatch: staged module".into());
        }
        let result = async {
            self.extract(&bytes).map_err(install_error)?;
            let proc = Proc::spawn(&self.candidate()).await?;
            let status = tokio::time::timeout(
                Duration::from_secs(10),
                proc.request("rns_status", serde_json::Value::Null),
            )
            .await;
            tokio::task::spawn_blocking(move || proc.stop())
                .await
                .map_err(|e| format!("install_failed: {e}"))?;
            if !matches!(status, Ok(Ok(value)) if value["running"] == false) {
                return Err("mesh_module_failed: invalid status".to_string());
            }
            Ok(Some(marker))
        }
        .await;
        if result.is_err() {
            let _ = self.cancel_prepared();
        }
        result
    }

    pub fn commit(&self, marker: &Marker) -> io::Result<()> {
        let binary = self.binary();
        let old = binary.with_extension("old");
        let result = (|| {
            fs::write(self.pending(), serde_json::to_vec(marker)?)?;
            if binary.exists() {
                fs::rename(&binary, &old)?;
            }
            fs::rename(self.candidate(), &binary)?;
            fs::rename(self.pending(), self.marker())
        })();
        if result.is_err() {
            self.recover()?;
        } else {
            self.discard_staged();
            let _ = fs::remove_file(old);
        }
        result
    }

    #[cfg(test)]
    pub(super) fn unpack(&self, gz: &Path, marker: &Marker) -> io::Result<()> {
        self.recover()?;
        if let Err(e) = self.extract(&fs::read(gz)?) {
            self.recover()?;
            return Err(e);
        }
        self.commit(marker)
    }
}

fn install_error(e: io::Error) -> String {
    format!("install_failed: {e}")
}
