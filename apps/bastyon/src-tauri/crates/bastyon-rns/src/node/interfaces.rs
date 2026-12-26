//! Конфигурация интерфейсов Reticulum. Сетевые адреса проверяем до записи
//! файла, независимо от проверки формы в клиенте.

use crate::types::IfaceConfig;
use std::collections::HashSet;
use std::fmt::Write as _;

fn local_ip(s: &str) -> bool {
    s.parse::<std::net::Ipv4Addr>()
        .is_ok_and(|ip| ip.is_private() || ip.is_loopback() || ip.is_link_local())
}

fn valid_host(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 253
        && s.chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | ':' | '_' | '%'))
}

#[cfg(not(windows))]
fn valid_port_path(s: &str) -> bool {
    !s.is_empty()
        && !s.starts_with("tcp:")
        && s.len() <= 200
        && s.chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_' | '/' | ':' | '\\'))
}

/// Текст конфига в формате Python RNS. Значения проверяются: конфиг умеет
/// PipeInterface, который запускает команды, — подмешать секцию нельзя.
pub(crate) fn config_text(ifaces: &[IfaceConfig]) -> Result<String, String> {
    let mut out = String::from(
        "[reticulum]\n  enable_transport = No\n  share_instance = No\n  panic_on_interface_error = No\n\n[logging]\n  loglevel = 2\n\n[interfaces]\n",
    );
    let mut seen = HashSet::new();
    for iface in ifaces {
        let name = iface.name();
        if !seen.insert(name.clone()) {
            continue;
        }
        match iface {
            IfaceConfig::Server { host, port } => {
                if !local_ip(host) || *port < 1024 {
                    return Err(format!("bad_interface: {name}"));
                }
                let _ = write!(
                    out,
                    "  [[{name}]]
    type = TCPServerInterface
    enabled = yes
    listen_ip = {host}
    listen_port = {port}
    max_connections = 8
"
                );
            }
            IfaceConfig::Tcp { host, port } | IfaceConfig::Modem { host, port } => {
                if !valid_host(host)
                    || *port == 0
                    || (matches!(iface, IfaceConfig::Modem { .. }) && !local_ip(host))
                {
                    return Err(format!("bad_interface: {name}"));
                }
                let _ = write!(
                    out,
                    "  [[{name}]]\n    type = TCPClientInterface\n    enabled = yes\n    target_host = {host}\n    target_port = {port}\n    retry_initial = yes\n"
                );
            }
            IfaceConfig::Auto => {
                let _ = write!(
                    out,
                    "  [[{name}]]\n    type = AutoInterface\n    enabled = yes\n"
                );
            }
            // На Windows у rns-net нет последовательного порта (termios).
            #[cfg(windows)]
            IfaceConfig::Rnode { .. } => return Err(format!("unsupported: {name}")),
            #[cfg(not(windows))]
            IfaceConfig::Rnode {
                port,
                frequency,
                bandwidth,
                spreading_factor,
                coding_rate,
                tx_power,
                fd,
            } => {
                let ok = valid_port_path(port)
                    && fd.is_none_or(|fd| fd >= 0)
                    && (100_000_000..=3_000_000_000).contains(frequency)
                    && (7_800..=1_625_000).contains(bandwidth)
                    && (5..=12).contains(spreading_factor)
                    && (5..=8).contains(coding_rate)
                    && (-9..=37).contains(tx_power);
                if !ok {
                    return Err(format!("bad_interface: {name}"));
                }
                let source = match fd {
                    Some(fd) => format!("fd = {fd}"),
                    None => format!("port = {port}"),
                };
                let _ = write!(
                    out,
                    "  [[{name}]]\n    type = RNodeInterface\n    enabled = yes\n    {source}\n    frequency = {frequency}\n    bandwidth = {bandwidth}\n    txpower = {tx_power}\n    spreadingfactor = {spreading_factor}\n    codingrate = {coding_rate}\n"
                );
            }
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn config_lists_interfaces_in_python_format() {
        let r = config_text(&[
            IfaceConfig::Tcp {
                host: "rns.example.org".into(),
                port: 4242,
            },
            IfaceConfig::Auto,
            IfaceConfig::Rnode {
                port: "/dev/cu.usbserial-0001".into(),
                frequency: 869_525_000,
                bandwidth: 125_000,
                spreading_factor: 8,
                coding_rate: 5,
                tx_power: 14,
                fd: None,
            },
            IfaceConfig::Auto,
        ]);
        // На Windows RNode нет (у rns-net там нет последовательного порта):
        // конфиг с ним — отказ, а не узел без радио.
        if cfg!(windows) {
            assert_eq!(r.unwrap_err(), "unsupported: RNode /dev/cu.usbserial-0001");
            return;
        }
        let text = r.unwrap();
        assert!(text.contains("share_instance = No"));
        assert!(text.contains("[[rns.example.org:4242]]\n    type = TCPClientInterface"));
        assert!(text.contains("target_port = 4242"));
        assert_eq!(text.matches("type = AutoInterface").count(), 1);
        assert!(text.contains("port = /dev/cu.usbserial-0001"));
        assert!(text.contains("spreadingfactor = 8"));
        let parsed = rns_net::config::parse(&text).unwrap();
        assert_eq!(parsed.interfaces.len(), 3);
        assert!(!parsed.reticulum.share_instance);
    }

    #[test]
    fn config_refuses_injected_sections() {
        for host in [
            "evil\n  [[x]]\n    type = PipeInterface",
            "a b",
            "h#x",
            "[x]",
            "",
        ] {
            let r = config_text(&[IfaceConfig::Tcp {
                host: host.into(),
                port: 4242,
            }]);
            assert!(r.is_err(), "{host:?} passed");
        }
        let r = config_text(&[IfaceConfig::Rnode {
            port: "/dev/tty\ncommand = rm".into(),
            frequency: 869_525_000,
            bandwidth: 125_000,
            spreading_factor: 8,
            coding_rate: 5,
            tx_power: 14,
            fd: None,
        }]);
        assert!(r.is_err());
        // Android: вместо пути — дескриптор моста. На Windows RNode нет.
        let r = config_text(&[IfaceConfig::Rnode {
            port: "usb-1234".into(),
            frequency: 869_525_000,
            bandwidth: 125_000,
            spreading_factor: 8,
            coding_rate: 5,
            tx_power: 14,
            fd: Some(42),
        }]);
        if cfg!(windows) {
            assert_eq!(r.unwrap_err(), "unsupported: RNode usb-1234");
            return;
        }
        let text = r.unwrap();
        assert!(
            text.contains("\n    fd = 42\n") && !text.contains("\n    port = "),
            "{text}"
        );
    }

    #[test]
    fn local_endpoints_never_bind_wildcards_or_resolve_names() {
        #[cfg(not(windows))]
        assert!(!valid_port_path("tcp:127.0.0.1:7633"));
        assert!(!config_text(&[]).unwrap().contains("TCPServerInterface"));
        for host in [
            "0.0.0.0",
            "::",
            "example.org",
            "192.168.01.1",
            "239.0.0.1",
            "8.8.8.8",
            "192.168.0.1\n",
        ] {
            assert!(config_text(&[IfaceConfig::Server {
                host: host.into(),
                port: 4242
            }])
            .is_err());
            assert!(config_text(&[IfaceConfig::Modem {
                host: host.into(),
                port: 4242
            }])
            .is_err());
        }
        let server = |port| IfaceConfig::Server {
            host: "192.168.1.5".into(),
            port,
        };
        assert!(config_text(&[server(80)]).is_err());
        let text = config_text(&[
            server(4242),
            server(4242),
            IfaceConfig::Modem {
                host: "169.254.1.2".into(),
                port: 4242,
            },
        ])
        .unwrap();
        assert_eq!(text.matches("type = TCPServerInterface").count(), 1);
        assert!(text
            .contains("listen_ip = 192.168.1.5\n    listen_port = 4242\n    max_connections = 8"));
        assert!(text.contains("target_host = 169.254.1.2"));
        assert!(!text.contains("AutoInterface"));
    }
}
