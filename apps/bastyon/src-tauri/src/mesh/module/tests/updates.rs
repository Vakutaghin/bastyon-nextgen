use super::*;
use crate::mesh::host::Proc;
use std::fs;
use std::io::Read;
use std::net::TcpListener;
use std::time::Duration;

fn pin_for(bytes: &[u8]) -> Pin {
    Pin {
        sha256: Box::leak(hex::encode(Sha256::digest(bytes)).into_boxed_str()),
        size: bytes.len() as u64,
    }
}

fn existing(name: &str) -> ModulePaths {
    let dir = temp_dir(name);
    let paths = ModulePaths::new(dir.clone());
    let old = Marker {
        version: "previous".into(),
        sha256: "00".repeat(32),
    };
    paths
        .unpack(&gz(&dir, "previous.gz", b"previous"), &old)
        .unwrap();
    paths
}

fn assert_previous(paths: &ModulePaths) {
    assert_eq!(paths.installed().unwrap().version, "previous");
    assert_eq!(fs::read(paths.binary()).unwrap(), b"previous");
}

async fn serve(
    paths: &ModulePaths,
    pin: &Pin,
    body: Vec<u8>,
    interrupt: bool,
) -> Result<(), String> {
    let server = TcpListener::bind("127.0.0.1:0").unwrap();
    let url = format!("http://{}/module.gz", server.local_addr().unwrap());
    let (tx, mut rx) = watch::channel(false);
    let (done, wait) = std::sync::mpsc::channel::<()>();
    let thread = std::thread::spawn(move || {
        let (mut stream, _) = server.accept().unwrap();
        let mut buf = [0; 1024];
        assert!(stream.read(&mut buf).unwrap() > 0);
        write!(
            stream,
            "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
            body.len()
        )
        .unwrap();
        if interrupt {
            stream.write_all(&body[..1]).unwrap();
            let _ = wait.recv_timeout(Duration::from_secs(5));
        } else {
            stream.write_all(&body).unwrap();
        }
    });
    let client = reqwest::Client::builder().no_proxy().build().unwrap();
    let result = stage_from(&client, paths, pin, &url, &mut rx, |received, _| {
        if interrupt && received > 0 {
            tx.send(true).unwrap();
        }
    })
    .await;
    drop(done);
    thread.join().unwrap();
    result
}

#[tokio::test]
async fn cancelled_before_headers_does_not_wait_for_the_server() {
    let dir = temp_dir("headers");
    let paths = ModulePaths::new(dir.clone());
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}/module.gz", listener.local_addr().unwrap());
    let (tx, mut rx) = watch::channel(false);
    let (done, wait) = tokio::sync::oneshot::channel::<()>();
    let server = tokio::spawn(async move {
        let (_stream, _) = listener.accept().await.unwrap();
        tx.send(true).unwrap();
        let _ = wait.await;
    });
    let client = reqwest::Client::builder().no_proxy().build().unwrap();
    let result = tokio::time::timeout(
        Duration::from_secs(5),
        stage_from(
            &client,
            &paths,
            &pin_for(b"example"),
            &url,
            &mut rx,
            |_, _| {},
        ),
    )
    .await
    .unwrap();
    assert_eq!(result.unwrap_err(), "cancelled");
    drop(done);
    server.await.unwrap();
    assert!(!paths.staged().exists());
    fs::remove_dir_all(dir).unwrap();
}

#[tokio::test]
async fn cancelled_damaged_and_replaced_archives_keep_previous_install() {
    let paths = existing("retry");
    let archive = fs::read(gz(paths.dir(), "new.gz", b"new")).unwrap();
    let pin = pin_for(&archive);
    assert_eq!(
        serve(&paths, &pin, archive.clone(), true)
            .await
            .unwrap_err(),
        "cancelled"
    );
    assert!(!paths.staged().with_extension("part").exists());
    assert_previous(&paths);
    for corrupted in [vec![0; archive.len()], vec![0; archive.len() - 1]] {
        let error = serve(&paths, &pin, corrupted, false).await.unwrap_err();
        assert!(error.starts_with("hash_mismatch") || error.starts_with("size_mismatch"));
        assert!(!paths.staged_for(&pin));
        assert_previous(&paths);
    }
    serve(&paths, &pin, archive.clone(), false).await.unwrap();
    assert!(paths.prepare(&pin_for(b"other")).await.unwrap().is_none());
    assert!(paths.staged_for(&pin));
    fs::write(paths.staged(), vec![0; archive.len()]).unwrap();
    assert!(paths
        .prepare(&pin)
        .await
        .unwrap_err()
        .starts_with("hash_mismatch"));
    assert!(!paths.staged().exists() && !paths.staged_marker().exists());
    assert_previous(&paths);
    fs::remove_dir_all(paths.dir()).unwrap();
}

#[test]
fn interrupted_replacement_and_rename_error_restore_binary_and_marker() {
    let paths = existing("rollback");
    let old = paths.binary().with_extension("old");
    let pending = paths.dir().join("install.pending");
    for after_swap in [false, true] {
        fs::write(&pending, b"pending").unwrap();
        fs::rename(paths.binary(), &old).unwrap();
        if after_swap {
            fs::write(paths.binary(), b"next").unwrap();
        }
        paths.recover().unwrap();
        paths.recover().unwrap();
        assert_previous(&paths);
        assert!(!old.exists() && !pending.exists());
    }
    // Кандидат исчез непосредственно перед переименованием.
    assert!(paths
        .commit(&Marker {
            version: "next".into(),
            sha256: "ab".repeat(32)
        })
        .is_err());
    assert_previous(&paths);
    fs::remove_dir_all(paths.dir()).unwrap();
}

fn hello_only(dir: &std::path::Path, protocol: u32) -> Vec<u8> {
    let hello = serde_json::json!({"hello":{"protocol":protocol}});
    #[cfg(unix)]
    let body = format!("#!/bin/sh\necho '{hello}'\n").into_bytes();
    #[cfg(windows)]
    let body = {
        // Windows needs an actual executable, not a shell script renamed to .exe.
        let source = dir.join("hello.rs");
        let exe = dir.join("hello.exe");
        fs::write(
            &source,
            format!(r##"fn main() {{ println!("{{}}", r#"{hello}"#); }}"##),
        )
        .unwrap();
        assert!(std::process::Command::new("rustc")
            .arg(&source)
            .arg("-o")
            .arg(&exe)
            .status()
            .unwrap()
            .success());
        fs::read(exe).unwrap()
    };
    fs::read(gz(dir, "wrong.gz", &body)).unwrap()
}

#[tokio::test]
async fn incompatible_protocol_is_rejected_before_replacement() {
    let paths = existing("protocol");
    let bytes = hello_only(paths.dir(), 99);
    let pin = pin_for(&bytes);
    serve(&paths, &pin, bytes, false).await.unwrap();
    assert_eq!(
        paths.prepare(&pin).await.unwrap_err(),
        "mesh_module_outdated: protocol 99"
    );
    assert_previous(&paths);
    assert!(!paths.staged_for(&pin));
    fs::remove_dir_all(paths.dir()).unwrap();
}

#[tokio::test]
async fn quitting_after_hello_is_not_a_successful_upgrade() {
    let paths = existing("early-exit");
    let bytes = hello_only(paths.dir(), 1);
    let pin = pin_for(&bytes);
    serve(&paths, &pin, bytes, false).await.unwrap();
    assert!(paths
        .prepare(&pin)
        .await
        .unwrap_err()
        .starts_with("mesh_module_failed"));
    assert_previous(&paths);
    fs::remove_dir_all(paths.dir()).unwrap();
}

/// Два доверенных архива текущей ОС, от предыдущего и текущего выпусков.
#[tokio::test]
#[ignore]
async fn offline_install_update_restart_and_remove() {
    let previous =
        fs::read(std::env::var_os("MESH_TEST_PREVIOUS").expect("MESH_TEST_PREVIOUS")).unwrap();
    let current =
        fs::read(std::env::var_os("MESH_TEST_CURRENT").expect("MESH_TEST_CURRENT")).unwrap();
    assert_ne!(pin_for(&previous), pin_for(&current));
    let dir = temp_dir("offline");
    let paths = ModulePaths::new(dir.clone());
    assert!(paths.installed().is_none());
    let profile = dir.join("reticulum");
    fs::create_dir(&profile).unwrap();
    fs::write(profile.join("example"), b"kept").unwrap();
    for archive in [previous, current] {
        let pin = pin_for(&archive);
        serve(&paths, &pin, archive, false).await.unwrap();
        // Локальный сервер уже остановлен.
        let marker = paths.prepare(&pin).await.unwrap().unwrap();
        paths.commit(&marker).unwrap();
        paths.recover().unwrap();
        assert_eq!(paths.installed(), Some(marker));
        assert!(!paths.staged_for(&pin));
        let proc = Proc::spawn(&paths.binary()).await.unwrap();
        let status = proc
            .request("rns_status", serde_json::Value::Null)
            .await
            .unwrap();
        assert_eq!(status["running"], false);
        proc.stop();
    }
    paths.remove().unwrap();
    assert_eq!(paths.installed(), None);
    assert_eq!(fs::read(profile.join("example")).unwrap(), b"kept");
    fs::remove_dir_all(dir).unwrap();
}
