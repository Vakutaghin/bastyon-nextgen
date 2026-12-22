//! Дублируем только факт включения, чтобы потеря localStorage не открыла
//! прямой маршрут. Маркер рядом с каталогом пакета переживает его замену.
//! Отсутствие маркера не разрешает сеть без ответа окна.

use std::io::ErrorKind;
use std::path::Path;

pub(super) fn reconcile(root: &Path, enabled: bool) -> Result<bool, String> {
    let path = root.with_file_name("tor-enabled");
    if enabled {
        match std::fs::File::create_new(&path) {
            Ok(_) => return Ok(true),
            Err(e) if e.kind() == ErrorKind::AlreadyExists => {}
            Err(_) => return Err("tor_storage".into()),
        }
    }
    match std::fs::symlink_metadata(path) {
        Ok(meta) if meta.is_file() => Ok(true),
        Err(e) if e.kind() == ErrorKind::NotFound && !enabled => Ok(false),
        _ => Err("tor_storage".into()),
    }
}

pub(super) fn clear(root: &Path) -> Result<(), String> {
    match std::fs::remove_file(root.with_file_name("tor-enabled")) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(()),
        Err(_) => Err("tor_storage".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lost_window_preference_does_not_disable_tor() {
        let dir = std::env::temp_dir().join(format!("bst-tor-choice-{}", std::process::id()));
        std::fs::create_dir(&dir).unwrap();
        let root = dir.join("tor");
        assert!(!reconcile(&root, false).unwrap());
        assert!(reconcile(&root, true).unwrap());
        assert!(reconcile(&root, true).unwrap());
        assert!(reconcile(&root, false).unwrap());
        clear(&root).unwrap();
        assert!(!reconcile(&root, false).unwrap());
        let invalid = dir.join("tor-enabled");
        std::fs::create_dir(&invalid).unwrap();
        assert!(reconcile(&root, false).is_err());
        assert!(reconcile(&root, true).is_err());
        assert!(clear(&root).is_err());
        std::fs::remove_dir(invalid).unwrap();
        std::fs::remove_dir(dir).unwrap();
    }
}
