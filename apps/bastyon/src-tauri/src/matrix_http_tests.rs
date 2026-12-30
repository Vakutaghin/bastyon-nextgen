// Exercise the actual HTTP plugin's IPC serializer. No external DNS, proxy,
// credentials or Matrix homeserver is involved.
use std::{io, sync::Arc, time::Duration};
use tauri_plugin_http::reqwest::{self, dns, Client};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

struct TestDns;

impl dns::Resolve for TestDns {
    fn resolve(&self, _: dns::Name) -> dns::Resolving {
        Box::pin(async { Err(io::Error::other("private resolver detail").into()) })
    }
}

fn client() -> Client {
    Client::builder()
        .no_proxy()
        .dns_resolver(Arc::new(TestDns))
        .timeout(Duration::from_secs(3))
        .build()
        .unwrap()
}

fn serialized(error: reqwest::Error) -> String {
    let error = tauri_plugin_http::Error::Network(error);
    serde_json::to_value(error)
        .unwrap()
        .as_str()
        .unwrap()
        .to_owned()
}

#[tokio::test]
async fn matrix_dns_failure_is_redacted_only_for_auth_requests() {
    let client = client();
    for path in ["v3/login", "r0/register", "v3/register/available"] {
        let url = format!("https://chat.invalid/base/_matrix/client/{path}?username=secret");
        let error = client.post(url).send().await.unwrap_err();
        assert_eq!(serialized(error), "matrix-send:dns");
    }
    let error = client
        .get("https://chat.invalid/_matrix/client/v3/sync")
        .send()
        .await
        .unwrap_err();
    let expected = error.to_string();
    assert_eq!(serialized(error), expected);
}

#[tokio::test]
async fn matrix_refused_connection_retains_only_os_code() {
    // A bound, non-listening socket can silently drop SYNs on macOS.
    let server = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = server.local_addr().unwrap();
    drop(server);
    let url = format!("http://{addr}/_matrix/client/v3/login?access_token=secret");
    let error = client().post(url).send().await.unwrap_err();
    let msg = serialized(error);
    let code = msg
        .strip_prefix("matrix-send:refused:")
        .unwrap_or_else(|| panic!("{msg}"));
    assert!(code.parse::<u16>().is_ok());
}

#[tokio::test]
async fn matrix_tls_handshake_failure_is_distinct_from_tcp() {
    let server = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!(
        "https://{}/_matrix/client/v3/login",
        server.local_addr().unwrap()
    );
    let peer = tokio::spawn(async move {
        let (mut stream, _) = server.accept().await.unwrap();
        let mut hello = [0; 4096];
        stream.read(&mut hello).await.unwrap();
        stream
            .write_all(b"HTTP/1.1 400 Bad Request\r\n\r\n")
            .await
            .unwrap();
    });
    let error = client().post(url).send().await.unwrap_err();
    assert_eq!(serialized(error), "matrix-send:tls");
    peer.await.unwrap();
}

#[tokio::test]
async fn matrix_request_deadline_is_not_a_connect_timeout() {
    let server = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!(
        "http://{}/_matrix/client/v3/login",
        server.local_addr().unwrap()
    );
    let error = client()
        .post(url)
        .timeout(Duration::from_millis(200))
        .send()
        .await
        .unwrap_err();
    assert_eq!(serialized(error), "matrix-send:timeout");
}
