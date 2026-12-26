use super::*;

/// Run with RNS_PYTHON, RNS_PEER_PY and a fresh RNS_TEST_DIR as for python_peer.
/// Credentials are synthetic and never part of the app's settings.
#[test]
#[ignore]
fn python_ifac() {
    init_log();
    let python = std::env::var("RNS_PYTHON").unwrap();
    let script = std::env::var("RNS_PEER_PY").unwrap();
    let base = PathBuf::from(std::env::var("RNS_TEST_DIR").unwrap());
    for radio in [false, true] {
        for (name, key) in [("lab", "fixture"), ("other", "fixture"), ("lab", "other")] {
            let dir = base.join(format!("{}-{radio}-{name}-{key}", std::process::id()));
            let port = std::net::TcpListener::bind("127.0.0.1:0")
                .unwrap()
                .local_addr()
                .unwrap()
                .port();
            let mut flags = vec!["--ifac"];
            if radio {
                flags.push("--kiss");
            }
            let mut peer = Peer::with_flags(&python, &script, &dir.join("peer"), port, &flags);
            let iface = if radio {
                let path = peer.expect("virtual port", |v| v["port"].is_string());
                IfaceConfig::Rnode {
                    port: path["port"].as_str().unwrap().to_owned(),
                    frequency: 868_000_000,
                    bandwidth: 125000,
                    spreading_factor: 8,
                    coding_rate: 5,
                    tx_power: 7,
                    fd: None,
                }
            } else {
                IfaceConfig::Tcp {
                    host: "127.0.0.1".into(),
                    port,
                }
            };
            let ready = peer.expect("ready", |v| v["ready"].is_string());
            let dest = ready["ready"].as_str().unwrap();
            let options = StartOptions {
                identity: hex::decode(VECTOR).unwrap(),
                display_name: "Rusty".into(),
                interfaces: vec![iface],
                propagation_node: None,
            };
            let config = config_text(&options.interfaces).unwrap()
                + &format!("    networkname = {name}\n    passphrase = {key}\n");
            let (tx, rx) = mpsc::channel();
            let runtime = Runtime::start_configured(
                options,
                dir.join("rust"),
                move |ev| {
                    let _ = tx.send(ev);
                },
                config,
            )
            .unwrap();
            expect_ev(&rx, "online", |ev| {
                matches!(ev, RnsEvent::Interface { online: true, .. })
            });
            let our = runtime.started().address;
            thread::sleep(Duration::from_millis(500));
            runtime.announce().unwrap();
            peer.cmd(json!({"announce":true}));
            if name == "lab" && key == "fixture" {
                expect_ev(
                    &rx,
                    "announce",
                    |ev| matches!(ev, RnsEvent::Announce {dest: d, ..} if d == dest),
                );
                peer.expect("announce", |v| v["announce"]["dest"] == our);
                runtime
                    .send(
                        parse_hash::<16>(dest).unwrap(),
                        "",
                        "out",
                        &[],
                        Method::Opportunistic,
                        None,
                    )
                    .unwrap();
                peer.expect("signed message", |v| {
                    v["message"]["content"] == "out" && v["message"]["signature"] == true
                });
                peer.cmd(json!({"send":our, "text":"back", "method":"opportunistic"}));
                expect_ev(&rx, "inbound", |ev| is_message(ev, "back", "opportunistic"));
            } else {
                thread::sleep(Duration::from_secs(2));
                assert!(runtime.paths().is_empty());
                assert!(!rx
                    .try_iter()
                    .any(|ev| matches!(ev, RnsEvent::Announce { .. })));
                peer.cmd(json!({"seen":our}));
                assert_eq!(
                    peer.expect("path check", |v| v["seen"].is_boolean())["seen"],
                    false
                );
            }
            runtime.stop();
            eprintln!(
                "IFAC passed radio={radio} matching_name={} matching_key={}",
                name == "lab",
                key == "fixture"
            );
        }
    }
}
