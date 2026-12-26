use super::*;
use sha2::{Digest, Sha256};
use std::io::Write;

mod updates;

fn temp_dir(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("mesh-module-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

fn gz(dir: &Path, name: &str, body: &[u8]) -> PathBuf {
    let path = dir.join(name);
    let mut enc = flate2::write::GzEncoder::new(
        std::fs::File::create(&path).unwrap(),
        flate2::Compression::fast(),
    );
    enc.write_all(body).unwrap();
    enc.finish().unwrap();
    path
}

#[test]
fn pin_needs_a_hash_and_a_size() {
    let sha = "ab".repeat(32);
    let sha: &'static str = Box::leak(sha.into_boxed_str());
    assert_eq!(
        parse_pin(Some(sha), Some("5242880")),
        Some(Pin {
            sha256: sha,
            size: 5_242_880
        })
    );
    assert_eq!(parse_pin(None, Some("1")), None, "сборка без модуля");
    assert_eq!(parse_pin(Some(sha), None), None);
    assert_eq!(parse_pin(Some("abc"), Some("1")), None, "не хэш");
    assert_eq!(parse_pin(Some(sha), Some("0")), None);
    assert_eq!(parse_pin(Some(sha), Some("много")), None);
}

#[test]
fn archive_is_in_the_release_of_this_version() {
    assert_eq!(
            archive_url("0.13.5", "darwin-aarch64"),
            "https://github.com/Vakutaghin/bastyon-nextgen/releases/download/v0.13.5/_bastyon-mesh-darwin-aarch64.gz"
        );
    assert_eq!(platform_key("windows", "x86_64"), Some("windows-x86_64"));
    assert_eq!(platform_key("windows", "aarch64"), None);
    assert_eq!(platform_key("freebsd", "x86_64"), None);
}

#[test]
fn installed_needs_the_binary_and_the_marker() {
    let dir = temp_dir("installed");
    let paths = ModulePaths::new(dir.clone());
    let marker = Marker {
        version: "0.12.0".into(),
        sha256: "ab".repeat(32),
    };
    assert_eq!(paths.installed(), None);

    let archive = gz(&dir, "m.gz", b"#!/bin/sh\necho mesh\n");
    paths.unpack(&archive, &marker).unwrap();
    assert_eq!(paths.installed(), Some(marker.clone()));
    assert_eq!(
        std::fs::read(paths.binary()).unwrap(),
        b"#!/bin/sh\necho mesh\n"
    );
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mode = std::fs::metadata(paths.binary())
            .unwrap()
            .permissions()
            .mode();
        assert_eq!(mode & 0o111, 0o111);
    }

    std::fs::remove_file(paths.binary()).unwrap();
    assert_eq!(paths.installed(), None, "без программы");

    paths.unpack(&archive, &marker).unwrap();
    paths.remove().unwrap();
    assert_eq!(paths.installed(), None);
    assert!(!paths.binary().exists());
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn broken_archive_leaves_the_old_module_in_place() {
    let dir = temp_dir("broken");
    let paths = ModulePaths::new(dir.clone());
    let marker = Marker {
        version: "0.11.3".into(),
        sha256: "cd".repeat(32),
    };
    paths.unpack(&gz(&dir, "ok.gz", b"old"), &marker).unwrap();
    let broken = dir.join("broken.gz");
    std::fs::write(&broken, b"not a gzip").unwrap();
    let next = Marker {
        version: "0.12.0".into(),
        sha256: "ef".repeat(32),
    };
    assert!(paths.unpack(&broken, &next).is_err());
    assert_eq!(paths.installed(), Some(marker));
    assert_eq!(std::fs::read(paths.binary()).unwrap(), b"old");
    assert!(!paths.binary().with_extension("unpack").exists());
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn leftovers_are_cleaned_but_the_module_stays() {
    let dir = temp_dir("leftovers");
    let paths = ModulePaths::new(dir.clone());
    let marker = Marker {
        version: "0.12.0".into(),
        sha256: "ab".repeat(32),
    };
    let archive = gz(&dir, "m.gz", b"mesh");
    paths.unpack(&archive, &marker).unwrap();
    std::fs::remove_file(archive).unwrap();
    for name in [
        "bastyon-mesh-linux-x86_64.gz",
        "bastyon-mesh-linux-x86_64.part",
        "x.unpack",
    ] {
        std::fs::write(dir.join(name), b"junk").unwrap();
    }
    paths.clean_leftovers();
    let mut left: Vec<String> = std::fs::read_dir(&dir)
        .unwrap()
        .flatten()
        .map(|e| e.file_name().to_string_lossy().to_string())
        .collect();
    left.sort();
    let binary = paths
        .binary()
        .file_name()
        .unwrap()
        .to_string_lossy()
        .to_string();
    assert_eq!(left, vec![binary, "install.json".to_string()]);
    let _ = std::fs::remove_dir_all(&dir);
}
