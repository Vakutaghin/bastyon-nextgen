// Bastyon: classify the original request before reqwest's Display loses its
// source chain. Never send a URL, error text or response to the webview here.
use std::error::Error;
use std::io::{self, ErrorKind};

pub(super) fn diagnostic(error: &reqwest::Error) -> Option<String> {
    let (_, path) = error.url()?.path().rsplit_once("/_matrix/client/")?;
    let (_, endpoint) = path.split_once('/')?;
    if !matches!(endpoint, "login" | "register" | "register/available") || !error.is_request() {
        return None;
    }

    let mut cause = if error.is_connect() {
        "connect"
    } else {
        "unknown"
    };
    let mut os_code = None;
    let mut source = error.source();
    while let Some(err) = source {
        if let Some(tls) = err.downcast_ref::<rustls::Error>() {
            cause = match tls {
                rustls::Error::InvalidCertificate(_) => "certificate",
                _ => "tls",
            };
            break;
        }
        if let Some(io) = err.downcast_ref::<io::Error>() {
            os_code = io.raw_os_error().and_then(|code| u16::try_from(code).ok());
            if cause != "dns" {
                cause = match io.kind() {
                    ErrorKind::ConnectionRefused => "refused",
                    ErrorKind::ConnectionReset => "reset",
                    ErrorKind::ConnectionAborted => "aborted",
                    ErrorKind::HostUnreachable | ErrorKind::NetworkUnreachable => "unreachable",
                    ErrorKind::PermissionDenied => "denied",
                    ErrorKind::BrokenPipe => "broken_pipe",
                    ErrorKind::UnexpectedEof if io.to_string() == "tls handshake eof" => "tls",
                    _ => cause,
                };
            }
            // io::Error::source() can skip the wrapped rustls::Error itself.
            source = io.get_ref().map(|inner| inner as &dyn Error);
        } else {
            // hyper-util 0.1 hides ConnectError. Its Display is a fixed label,
            // independent of the localized OS message in its source.
            match err.to_string().as_str() {
                "dns error" => cause = "dns",
                "tcp connect error" => cause = "tcp",
                _ => {}
            }
            source = err.source();
        }
    }
    if error.is_timeout() {
        cause = match cause {
            "dns" => "dns_timeout",
            "tcp" => "tcp_timeout",
            _ if error.is_connect() => "connect_timeout",
            _ => "timeout",
        };
    }
    Some(match os_code {
        Some(code) => format!("matrix-send:{cause}:{code}"),
        None => format!("matrix-send:{cause}"),
    })
}
