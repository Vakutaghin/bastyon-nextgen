//! Манифест и подписанный файл на одном маршруте. В окне нет
//! отдельной команды скачивания, которая могла бы заново выбрать прокси.
use super::{TorManager, TorStatus};
use std::time::Duration;
use tauri::{ipc::Channel, AppHandle, State};
use tauri_plugin_updater::UpdaterExt;

// Both editions use the same signing key. A mismatched manifest must not
// silently switch a user back to the other web engine.
fn same_edition(url: &tauri::Url, compatible: bool) -> bool {
    let Some(file) = url.path_segments().and_then(|mut segments| segments.next_back()) else {
        return false;
    };
    file.contains("-Bastyon-NextGen-Compatible-") == compatible
}

fn checked_proxy(
    expected_generation: u64,
    generation: u64,
    direct: bool,
    status: TorStatus,
    port: u16,
    expected_port: Option<u16>,
) -> Result<Option<String>, String> {
    if generation == expected_generation {
        match (direct, status, expected_port) {
            (true, TorStatus::Off, None) => return Ok(None),
            (false, TorStatus::Ready, Some(value)) if value == port && port > 0 => {
                return Ok(Some(format!("socks5h://127.0.0.1:{port}")))
            }
            _ => {}
        }
    }
    Err("tor_route_changed".into())
}

#[tauri::command]
pub async fn install_signed_update(
    app: AppHandle,
    mgr: State<'_, TorManager>,
    generation: u64,
    socks_port: Option<u16>,
    progress: Channel<serde_json::Value>,
) -> Result<bool, String> {
    let route = mgr.route();
    let result = route
        .run(async {
            let proxy = {
                let st = mgr.state.read().await;
                checked_proxy(
                    generation,
                    st.generation,
                    mgr.direct_selected(),
                    st.status,
                    st.socks_port,
                    socks_port,
                )?
            };
            let mut builder = app.updater_builder().timeout(Duration::from_secs(60));
            let expected = proxy
                .map(|url| url.parse::<tauri::Url>().map_err(|_| "tor_proxy"))
                .transpose()?;
            if let Some(url) = &expected {
                builder = builder.proxy(url.clone());
            }
            let updater = builder.build().map_err(|_| "update_config")?;
            let Some(mut update) = updater.check().await.map_err(|_| "update_check")? else {
                return Ok(None);
            };
            if !same_edition(&update.download_url, crate::startup::is_compatible(app.config())) {
                return Err("update_config".into());
            }
            route.register(|| ())?;
            // 2.12.0 переносит прокси из check в Update::download.
            if update.proxy != expected || (socks_port.is_some() && update.no_proxy) {
                return Err("tor_route_changed".into());
            }
            update.timeout = Some(Duration::from_secs(1800));
            let mut received = 0;
            let bytes = update
                .download(
                    |n, total| {
                        received += n;
                        let _ =
                            progress.send(serde_json::json!({"received":received, "total":total}));
                    },
                    || {},
                )
                .await
                .map_err(|_| "update_download_or_signature")?;
            Ok(Some((update, bytes)))
        })
        .await?;
    let Some((update, bytes)) = result else {
        return Ok(false);
    };
    route.register(|| ())?;
    // download завершил проверку подписи. Дальше сетевых операций нет.
    let _ = progress.send(serde_json::json!({"install":true}));
    crate::prepare_update_exit(app);
    update.install(bytes).map_err(|_| "update_install")?;
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn signed_updates_do_not_switch_editions() {
        for (file, compatible) in [
            ("Windows-Bastyon-NextGen-Compatible-x64-setup.exe", true),
            ("Windows-Bastyon-NextGen-1.2.3-x64-setup.exe", false),
            ("_update-macOS-Bastyon-NextGen-1.2.3-Intel.app.tar.gz", false),
        ] {
            let url = format!("https://example.test/{file}").parse().unwrap();
            assert!(same_edition(&url, compatible));
            assert!(!same_edition(&url, !compatible));
        }
    }
    // Никакого внешнего DNS, установки и обращения к релизам.
    #[cfg(debug_assertions)]
    #[tokio::test]
    async fn updater_uses_the_same_socks_for_manifest_and_file_then_rejects_unsigned_bytes() {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        let app = tauri::test::mock_builder()
            .plugin(tauri_plugin_updater::Builder::new().build())
            .build(tauri::generate_context!(test = true))
            .unwrap();
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let proxy = format!("socks5h://{}", listener.local_addr().unwrap());
        let server = async {
            for (host, body) in [
                (
                    "manifest.test",
                    r#"{"version":"99.0.0","url":"http://file.test/package","signature":"invalid"}"#,
                ),
                ("file.test", "unsigned"),
            ] {
                let (mut conn, _) = listener.accept().await.unwrap();
                let mut greeting = [0; 3];
                conn.read_exact(&mut greeting).await.unwrap();
                assert_eq!(greeting, [5, 1, 0]);
                conn.write_all(&[5, 0]).await.unwrap();
                let mut request = [0; 5];
                conn.read_exact(&mut request).await.unwrap();
                assert_eq!(request[..4], [5, 1, 0, 3]);
                let mut dest = vec![0; request[4] as usize];
                conn.read_exact(&mut dest).await.unwrap();
                assert_eq!(dest, host.as_bytes());
                assert_eq!(conn.read_u16().await.unwrap(), 80);
                conn.write_all(&[5, 0, 0, 1, 127, 0, 0, 1, 0, 80])
                    .await
                    .unwrap();
                let mut headers = Vec::new();
                while !headers.ends_with(b"\r\n\r\n") {
                    headers.push(conn.read_u8().await.unwrap());
                    assert!(headers.len() < 8192);
                }
                let response = format!(
                    "HTTP/1.1 200 OK\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{body}",
                    body.len()
                );
                conn.write_all(response.as_bytes()).await.unwrap();
            }
        };
        let client = async {
            let updater = app
                .updater_builder()
                .endpoints(vec!["http://manifest.test/latest.json".parse().unwrap()])
                .unwrap()
                .proxy(proxy.parse().unwrap())
                .build()
                .unwrap();
            let update = updater.check().await.unwrap().unwrap();
            let mut received = 0;
            assert!(update.download(|n, _| received += n, || {}).await.is_err());
            assert_eq!(received, 8);
        };
        tokio::time::timeout(Duration::from_secs(10), async {
            tokio::join!(server, client);
        })
        .await
        .unwrap();
    }

    #[test]
    fn changed_generation_port_and_policy_are_rejected_before_check() {
        let ready = TorStatus::Ready;
        assert_eq!(
            checked_proxy(3, 3, false, ready, 9250, Some(9250))
                .unwrap()
                .unwrap(),
            "socks5h://127.0.0.1:9250"
        );
        assert!(checked_proxy(3, 4, false, ready, 9250, Some(9250)).is_err());
        assert!(checked_proxy(3, 3, false, ready, 9251, Some(9250)).is_err());
        assert!(checked_proxy(3, 3, true, TorStatus::Off, 9250, Some(9250)).is_err());
        assert!(checked_proxy(3, 3, false, TorStatus::Off, 9250, None).is_err());
        assert_eq!(
            checked_proxy(3, 3, true, TorStatus::Off, 9250, None).unwrap(),
            None
        );
    }
}
