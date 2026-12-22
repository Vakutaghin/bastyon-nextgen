//! Размер одного сообщения IPC ограничен в обоих направлениях. Большое тело
//! запроса отправляется только после подготовки последней части.
use crate::{
    err_string, is_private_target, operation::Data, TorFetchRequest, TorFetchResponse, TorManager,
};
use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use serde::Serialize;
use std::time::Duration;
use tokio::io::{AsyncSeekExt, AsyncWriteExt};

const CHUNK: usize = 192 * 1024;
const MAX_FILE: u64 = 512 * 1024 * 1024;
const MAX_TEXT: u64 = 32 * 1024 * 1024;
const TOO_BIG: &str = "tor_body_too_large";
const INVALID: &str = "tor_bad_operation";

fn decode(data: &str) -> Result<Vec<u8>, String> {
    if data.len() > CHUNK / 3 * 4 {
        return Err(TOO_BIG.into());
    }
    B64.decode(data).map_err(|_| "tor_bad_base64".into())
}

#[derive(Serialize)]
pub struct TorChunk {
    pub body_b64: String,
    pub more: bool,
}

pub(crate) struct Download {
    response: reqwest::Response,
    pending: Vec<u8>,
    remaining: u64,
}

impl Download {
    fn new(response: reqwest::Response) -> Result<Self, String> {
        let mime = response
            .headers()
            .get(reqwest::header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .unwrap_or("")
            .to_ascii_lowercase();
        let remaining =
            if mime.starts_with("text/") || mime.contains("json") || mime.contains("xml") {
                MAX_TEXT
            } else {
                MAX_FILE
            };
        if response.content_length().is_some_and(|len| len > remaining) {
            return Err(TOO_BIG.into());
        }
        Ok(Self {
            response,
            pending: Vec::new(),
            remaining,
        })
    }

    async fn read(mut self) -> Result<(TorChunk, Option<Data>), String> {
        let mut bytes = Vec::new();
        loop {
            let n = (CHUNK - bytes.len()).min(self.pending.len());
            bytes.extend(self.pending.drain(..n));
            if bytes.len() == CHUNK {
                return Ok((
                    TorChunk {
                        body_b64: B64.encode(bytes),
                        more: true,
                    },
                    Some(Data::Download(Box::new(self))),
                ));
            }
            let Some(chunk) = self.response.chunk().await.map_err(|_| "tor_body_failed")? else {
                return Ok((
                    TorChunk {
                        body_b64: B64.encode(bytes),
                        more: false,
                    },
                    None,
                ));
            };
            self.remaining = self
                .remaining
                .checked_sub(chunk.len() as u64)
                .ok_or(TOO_BIG)?;
            let n = (CHUNK - bytes.len()).min(chunk.len());
            bytes.extend_from_slice(&chunk[..n]);
            self.pending.extend_from_slice(&chunk[n..]);
        }
    }
}

impl TorManager {
    pub async fn write_chunk(&self, id: &str, data: String) -> Result<(), String> {
        let (op, state) = self.take(id)?;
        let next = op
            .run(async {
                let bytes = decode(&data)?;
                let (mut file, size) = match state {
                    Data::Prepared => {
                        let root = self.paths.root.clone();
                        let file = tokio::task::spawn_blocking(move || tempfile::tempfile_in(root))
                            .await
                            .map_err(err_string)?
                            .map_err(err_string)?;
                        (tokio::fs::File::from_std(file), 0)
                    }
                    Data::Upload(file, size) => (file, size),
                    _ => return Err(INVALID.into()),
                };
                let total = size + bytes.len() as u64;
                if total > MAX_FILE {
                    return Err(TOO_BIG.into());
                }
                file.write_all(&bytes).await.map_err(err_string)?;
                Ok(Data::Upload(file, total))
            })
            .await?;
        op.park(next)
    }

    pub async fn read_chunk(&self, id: &str) -> Result<TorChunk, String> {
        let (op, Data::Download(download)) = self.take(id)? else {
            return Err(INVALID.into());
        };
        let (chunk, next) = op.run(download.read()).await?;
        if let Some(next) = next {
            op.park(next)?;
        }
        Ok(chunk)
    }

    pub async fn fetch(&self, req: TorFetchRequest) -> Result<TorFetchResponse, String> {
        let (op, state) = self.take(&req.id)?;
        let (result, next) = op
            .run(async {
                if is_private_target(&req.url) {
                    return Err("tor_fetch: private/loopback target rejected".into());
                }
                let client = self.pick_client(req.no_redirect).await?;
                let method =
                    reqwest::Method::from_bytes(req.method.as_bytes()).map_err(err_string)?;
                let head = method == reqwest::Method::HEAD;
                let mut builder = client.request(method, &req.url);
                for (k, v) in req.headers {
                    if !k.eq_ignore_ascii_case("content-length")
                        && !k.eq_ignore_ascii_case("transfer-encoding")
                    {
                        builder = builder.header(k, v);
                    }
                }
                match (state, req.body_b64) {
                    (Data::Prepared, Some(body)) => builder = builder.body(decode(&body)?),
                    (Data::Prepared, None) => (),
                    (Data::Upload(mut file, size), None) => {
                        file.flush().await.map_err(err_string)?;
                        file.rewind().await.map_err(err_string)?;
                        builder = builder
                            .header(reqwest::header::CONTENT_LENGTH, size)
                            .body(file);
                    }
                    _ => return Err(INVALID.into()),
                }
                if let Some(ms) = req.timeout_ms {
                    builder = builder.timeout(Duration::from_millis(ms.min(1_800_000)));
                }
                let resp = builder
                    .send()
                    .await
                    .map_err(|e| if e.is_timeout() { "tor_timeout" } else { "tor_fetch_failed" })?;
                let status = resp.status().as_u16();
                let final_url = resp.url().to_string();
                let status_text = resp.status().canonical_reason().unwrap_or("").to_string();
                let headers = resp
                    .headers()
                    .iter()
                    .filter_map(|(k, v)| v.to_str().ok().map(|s| (k.to_string(), s.to_string())))
                    .collect();
                let (chunk, next) = if head || matches!(status, 204 | 205 | 304) {
                    (
                        TorChunk {
                            body_b64: String::new(),
                            more: false,
                        },
                        None,
                    )
                } else {
                    Download::new(resp)?.read().await?
                };
                Ok((
                    TorFetchResponse {
                        status,
                        status_text,
                        headers,
                        body_b64: chunk.body_b64,
                        more: chunk.more,
                        final_url,
                        used_tor: true,
                    },
                    next,
                ))
            })
            .await?;
        if let Some(next) = next {
            op.park(next)?;
        }
        Ok(result)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        state::{TorPaths, TorStatus},
        testing,
    };
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::{TcpListener, TcpStream};

    // Один локальный SOCKS-стенд, без DNS, сети Tor и внешних серверов.
    async fn accept(server: &TcpListener) -> TcpStream {
        let (mut s, _) = server.accept().await.unwrap();
        assert_eq!(s.read_u8().await.unwrap(), 5);
        let len = s.read_u8().await.unwrap();
        s.read_exact(&mut vec![0; len as usize]).await.unwrap();
        s.write_all(&[5, 0]).await.unwrap();
        assert_eq!(s.read_u32().await.unwrap(), 0x05010003);
        let len = s.read_u8().await.unwrap();
        let mut host = vec![0; len as usize];
        s.read_exact(&mut host).await.unwrap();
        assert_eq!(host, b"service.test");
        let _port = s.read_u16().await.unwrap();
        s.write_all(&[5, 0, 0, 1, 127, 0, 0, 1, 0, 80])
            .await
            .unwrap();
        let mut request = vec![];
        while !request.ends_with(b"\r\n\r\n") && request.len() < 4096 {
            request.push(s.read_u8().await.unwrap());
        }
        assert!(request.starts_with(b"POST /test HTTP/1.1"));
        s
    }

    async fn setup(root: &std::path::Path) -> (TcpListener, TorManager, TorFetchRequest) {
        let server = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let mgr = testing::manager(TorPaths::from_root(root.to_owned()));
        mgr.state.write().await.status = TorStatus::Ready;
        mgr.state.write().await.socks_port = server.local_addr().unwrap().port();
        mgr.prepare_operation("job".into()).unwrap();
        let req=serde_json::from_value(serde_json::json!({"id":"job","url":"http://service.test/test","method":"POST","timeout_ms":3000})).unwrap();
        (server, mgr, req)
    }

    #[tokio::test]
    async fn upload_file_and_chunked_reply_are_released() {
        let root = tempfile::tempdir().unwrap();
        let (server, mgr, req) = setup(root.path()).await;
        let part = B64.encode(vec![42; CHUNK]);
        for _ in 0..2 {
            mgr.write_chunk("job", part.clone()).await.unwrap();
        }
        let peer = tokio::spawn(async move {
            let mut s = accept(&server).await;
            let mut body = vec![0; CHUNK * 2];
            s.read_exact(&mut body).await.unwrap();
            assert!(body.iter().all(|&v| v == 42));
            s.write_all(b"HTTP/1.1 200 OK\r\nConnection: close\r\n\r\n")
                .await
                .unwrap();
            body.push(1);
            s.write_all(&body).await.unwrap();
        });
        let result = mgr.fetch(req).await.unwrap();
        assert!(result.more && result.body_b64 == part);
        let next = mgr.read_chunk("job").await.unwrap();
        assert!(next.more && next.body_b64 == part);
        let last = mgr.read_chunk("job").await.unwrap();
        assert!(!last.more && last.body_b64 == "AQ==");
        peer.await.unwrap();
        assert!(mgr.jobs.lock().unwrap().is_empty());
        assert_eq!(std::fs::read_dir(root.path()).unwrap().count(), 0);
    }

    #[tokio::test]
    async fn reject_large_text_before_reading_body() {
        let root = tempfile::tempdir().unwrap();
        let (server, mgr, req) = setup(root.path()).await;
        let peer = tokio::spawn(async move {
            let mut s = accept(&server).await;
            s.write_all(b"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: 33554433\r\n\r\n").await.unwrap();
        });
        assert_eq!(mgr.fetch(req).await.unwrap_err(), TOO_BIG);
        peer.await.unwrap();
        assert!(mgr.jobs.lock().unwrap().is_empty());
        assert!(decode(&"a".repeat(CHUNK / 3 * 4 + 1)).is_err());
    }

    #[tokio::test]
    async fn cancel_after_post_drops_connection_without_resend() {
        let root = tempfile::tempdir().unwrap();
        let (server, mgr, mut req) = setup(root.path()).await;
        req.body_b64 = Some(B64.encode(b"one"));
        let tx = mgr.clone();
        let work = tokio::spawn(async move { tx.fetch(req).await });
        let mut s = tokio::time::timeout(Duration::from_secs(3), accept(&server))
            .await
            .unwrap();
        let mut body = [0; 3];
        s.read_exact(&mut body).await.unwrap();
        assert_eq!(&body, b"one");
        mgr.cancel("job");
        assert_eq!(work.await.unwrap().unwrap_err(), "tor_cancelled");
        assert_eq!(
            tokio::time::timeout(Duration::from_secs(2), s.read(&mut body))
                .await
                .unwrap()
                .unwrap(),
            0
        );
        assert!(mgr.jobs.lock().unwrap().is_empty());
    }
}
