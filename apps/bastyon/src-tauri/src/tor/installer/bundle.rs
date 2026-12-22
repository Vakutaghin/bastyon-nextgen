//! Staging и предыдущая версия находятся на том же томе, что и активный пакет.
//! Ни DataDirectory, ни torrc, ни кэш мостов не входят в переключение.
use super::*;
use bastyon_tor::pt_config::PtConfig;
use std::path::PathBuf;

pub(super) struct Partial(pub PathBuf);
impl Drop for Partial {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.0);
    }
}

fn present(file: &Path) -> bool {
    file.metadata().is_ok_and(|m| m.is_file() && m.len() > 0)
}

pub(super) fn complete(paths: &TorPaths) -> bool {
    let dir = paths.root.join("tor");
    let db = if dir.join("geoip").exists() {
        dir
    } else {
        paths.data_dir.clone()
    };
    let config = fs::read_to_string(paths.pt_dir.join("pt_config.json"))
        .ok()
        .and_then(|s| PtConfig::parse(&s));
    let valid = config.is_some_and(|pt| {
        ["obfs4", "meek_lite", "snowflake", "webtunnel"]
            .iter()
            .all(|kind| {
                pt.plugin_for(kind)
                    .is_some_and(|plugin| present(&paths.pt_program(&plugin.program)))
            })
    });
    valid && present(&paths.binary) && present(&db.join("geoip")) && present(&db.join("geoip6"))
}

pub(super) fn recover(paths: &TorPaths) -> Result<(), InstallError> {
    let live = paths.root.join("tor");
    let backup = paths.root.join(".previous");
    // Прерывание процесса между двумя rename.
    if !live.exists() && backup.is_dir() {
        fs::rename(backup, live)?;
    }
    Ok(())
}

fn missing() -> InstallError {
    InstallError::ExtractedFileMissing("tor_bundle".into())
}

pub(super) fn probe(paths: &TorPaths, cancel: &AtomicBool) -> Result<(), InstallError> {
    use std::process::{Command, Stdio};
    let dir = paths.root.join("tor");
    let mut cmd = Command::new(&paths.binary);
    cmd.current_dir(&dir)
        .arg("--version")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    #[cfg(target_os = "linux")]
    cmd.env("LD_LIBRARY_PATH", &dir);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    let mut child = cmd.spawn()?;
    let start = std::time::Instant::now();
    loop {
        match child.try_wait() {
            Ok(Some(s)) if s.success() => return Ok(()),
            Ok(Some(_)) => return Err(missing()),
            Ok(None)
                if !cancel.load(Ordering::SeqCst) && start.elapsed() < Duration::from_secs(8) =>
            {
                std::thread::sleep(Duration::from_millis(25))
            }
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(if cancel.load(Ordering::SeqCst) {
                    InstallError::Cancelled
                } else {
                    missing()
                });
            }
        }
    }
}

pub(super) fn activate(
    paths: &TorPaths,
    platform: &PlatformInfo,
    archive: &Path,
    cancel: &AtomicBool,
    check: impl FnOnce(&TorPaths, &AtomicBool) -> Result<(), InstallError>,
) -> Result<(), InstallError> {
    let staging = paths.root.join(".installing");
    if staging.exists() {
        fs::remove_dir_all(&staging)?;
    }
    fs::create_dir(&staging)?;
    let result = (|| {
        if cancel.load(Ordering::SeqCst) {
            return Err(InstallError::Cancelled);
        }
        if platform.is_zip {
            extract_zip(archive, &staging)?;
        } else {
            extract_tar_gz(archive, &staging)?;
        }
        let next = TorPaths::from_root(staging.clone());
        let dir = staging.join("tor");
        for name in ["geoip", "geoip6"] {
            fs::rename(next.data_dir.join(name), dir.join(name))?;
        }
        if !complete(&next) {
            return Err(missing());
        }
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&next.binary, fs::Permissions::from_mode(0o755))?;
            for item in fs::read_dir(&next.pt_dir)? {
                let file = item?;
                if file.file_type()?.is_file() && file.file_name() != "pt_config.json" {
                    fs::set_permissions(file.path(), fs::Permissions::from_mode(0o755))?;
                }
            }
        }
        check(&next, cancel)?;
        fs::write(dir.join(VERSION_MARKER), tor_version())?;
        if cancel.load(Ordering::SeqCst) {
            return Err(InstallError::Cancelled);
        }
        let live = paths.root.join("tor");
        let backup = paths.root.join(".previous");
        let old = live.exists();
        if old {
            if backup.exists() {
                fs::remove_dir_all(&backup)?;
            }
            fs::rename(&live, &backup)?;
        }
        if let Err(e) = fs::rename(dir, &live) {
            recover(paths)?;
            return Err(e.into());
        }
        Ok(())
    })();
    let _ = fs::remove_dir_all(staging);
    result
}
