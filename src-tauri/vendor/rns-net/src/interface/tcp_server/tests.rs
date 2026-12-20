use super::*;
use std::net::TcpStream;
use std::sync::mpsc::RecvTimeoutError;
use std::time::Duration;

// Bastyon: each test owns a local listener and stops it even on panic.
struct TestServer {
    addr: std::net::SocketAddr,
    control: ListenerControl,
}

impl TestServer {
    fn start(config: TcpServerConfig, first_id: u64) -> (Self, crate::event::EventReceiver) {
        let (tx, rx) = crate::event::channel();
        let (control, addr) =
            start_with_addr(config, tx, Arc::new(AtomicU64::new(first_id))).unwrap();
        (Self { addr, control }, rx)
    }

    fn connect(&self) -> TcpStream {
        TcpStream::connect(self.addr).unwrap()
    }

    fn assert_rejected(&self, rx: &crate::event::EventReceiver) {
        let mut client = self.connect();
        client
            .set_read_timeout(Some(Duration::from_secs(2)))
            .unwrap();
        match client.read(&mut [0]) {
            Ok(0) => {}
            Err(e) if e.kind() == io::ErrorKind::ConnectionReset => {}
            other => panic!("expected rejection, got {:?}", other),
        }
        assert!(matches!(
            rx.try_recv(),
            Err(std::sync::mpsc::TryRecvError::Empty)
        ));
    }
}

impl Drop for TestServer {
    fn drop(&mut self) {
        self.control.request_stop();
    }
}

fn make_server_config(interface_id: u64, max_connections: Option<usize>) -> TcpServerConfig {
    let mut config = TcpServerConfig {
        name: "test-server".into(),
        listen_ip: "127.0.0.1".into(),
        listen_port: 0,
        interface_id: InterfaceId(interface_id),
        max_connections,
        ingress_control: IngressControlConfig::enabled(),
        runtime: Arc::new(Mutex::new(TcpServerRuntime {
            max_connections: None,
        })),
    };
    let startup = TcpServerRuntime::from_config(&config);
    config.runtime = Arc::new(Mutex::new(startup));
    config
}

#[test]
fn accept_connection() {
    let config = make_server_config(1, None);

    let (server, rx) = TestServer::start(config, 1000);

    // Connect a client
    let _client = server.connect();

    // Should receive InterfaceUp with InterfaceInfo (dynamic)
    let event = rx.recv_timeout(Duration::from_secs(2)).unwrap();
    match event {
        Event::InterfaceUp(id, writer, info) => {
            assert_eq!(id, InterfaceId(1000));
            assert!(writer.is_some());
            assert!(info.is_some());
        }
        other => panic!("expected InterfaceUp, got {:?}", other),
    }
}

#[test]
fn spawned_client_inherits_ingress_control_config() {
    let mut config = make_server_config(11, None);
    config.ingress_control = IngressControlConfig::disabled();
    config.ingress_control.max_held_announces = 17;
    config.ingress_control.burst_hold = 1.5;
    config.ingress_control.burst_freq_new = 2.5;
    config.ingress_control.burst_freq = 3.5;
    config.ingress_control.new_time = 4.5;
    config.ingress_control.burst_penalty = 5.5;
    config.ingress_control.held_release_interval = 6.5;

    let (server, rx) = TestServer::start(config, 1100);

    let _client = server.connect();

    let event = rx.recv_timeout(Duration::from_secs(2)).unwrap();
    match event {
        Event::InterfaceUp(_, _, Some(info)) => {
            assert!(!info.ingress_control.enabled);
            assert_eq!(info.ingress_control.max_held_announces, 17);
            assert_eq!(info.ingress_control.burst_hold, 1.5);
            assert_eq!(info.ingress_control.burst_freq_new, 2.5);
            assert_eq!(info.ingress_control.burst_freq, 3.5);
            assert_eq!(info.ingress_control.new_time, 4.5);
            assert_eq!(info.ingress_control.burst_penalty, 5.5);
            assert_eq!(info.ingress_control.held_release_interval, 6.5);
        }
        other => panic!("expected InterfaceUp with InterfaceInfo, got {:?}", other),
    }
}

#[test]
fn listener_stop_prevents_new_accepts() {
    let config = make_server_config(15, None);
    let (server, rx) = TestServer::start(config, 1500);

    server.control.request_stop();
    // The listener owns the last sender. Disconnection confirms it stopped.
    assert!(matches!(
        rx.recv_timeout(Duration::from_secs(2)),
        Err(RecvTimeoutError::Disconnected)
    ));
}

#[test]
fn receive_frame_from_client() {
    let config = make_server_config(2, None);

    let (server, rx) = TestServer::start(config, 2000);

    let mut client = server.connect();

    assert!(matches!(
        rx.recv_timeout(Duration::from_secs(2)),
        Ok(Event::InterfaceUp(InterfaceId(2000), _, _))
    ));
    // Bastyon: an idle client must stay connected before its first frame.
    assert!(matches!(
        rx.recv_timeout(Duration::from_millis(100)),
        Err(RecvTimeoutError::Timeout)
    ));

    // Send an HDLC frame (>= 19 bytes)
    let payload: Vec<u8> = (0..32).collect();
    let framed = hdlc::frame(&payload);
    client.write_all(&framed).unwrap();

    // Should receive Frame event
    let event = rx.recv_timeout(Duration::from_secs(2)).unwrap();
    match event {
        Event::Frame {
            interface_id,
            data,
            rssi: _,
            snr: _,
        } => {
            assert_eq!(interface_id, InterfaceId(2000));
            assert_eq!(data, payload);
        }
        other => panic!("expected Frame, got {:?}", other),
    }
}

#[test]
fn send_frame_to_client() {
    let config = make_server_config(3, None);

    let (server, rx) = TestServer::start(config, 3000);

    let mut client = server.connect();
    client
        .set_read_timeout(Some(Duration::from_secs(2)))
        .unwrap();

    // Get the writer from InterfaceUp
    let event = rx.recv_timeout(Duration::from_secs(1)).unwrap();
    let mut writer = match event {
        Event::InterfaceUp(_, Some(w), _) => w,
        other => panic!("expected InterfaceUp with writer, got {:?}", other),
    };

    // Send a frame via writer
    let payload: Vec<u8> = (0..24).collect();
    writer.send_frame(&payload).unwrap();

    // Read from client side
    let expected = hdlc::frame(&payload);
    let mut buf = vec![0; expected.len()];
    client.read_exact(&mut buf).unwrap();
    assert_eq!(buf, expected);
}

#[test]
fn multiple_clients() {
    let config = make_server_config(4, None);

    let (server, rx) = TestServer::start(config, 4000);

    // Connect two clients
    let _client1 = server.connect();
    let _client2 = server.connect();

    // Collect InterfaceUp events
    let mut ids = Vec::new();
    for _ in 0..2 {
        let event = rx.recv_timeout(Duration::from_secs(2)).unwrap();
        match event {
            Event::InterfaceUp(id, _, _) => ids.push(id),
            other => panic!("expected InterfaceUp, got {:?}", other),
        }
    }

    // Should have unique IDs
    assert_eq!(ids.len(), 2);
    assert_ne!(ids[0], ids[1]);
}

#[test]
fn client_disconnect() {
    let config = make_server_config(5, None);

    let (server, rx) = TestServer::start(config, 5000);

    let client = server.connect();

    // Drain InterfaceUp
    let _ = rx.recv_timeout(Duration::from_secs(1)).unwrap();

    // Disconnect
    drop(client);

    // Should receive InterfaceDown
    let event = rx.recv_timeout(Duration::from_secs(2)).unwrap();
    assert!(
        matches!(event, Event::InterfaceDown(InterfaceId(5000))),
        "expected InterfaceDown(5000), got {:?}",
        event
    );
}

#[test]
fn server_bind_port() {
    let config = make_server_config(6, None);

    let (server, _rx) = TestServer::start(config, 6000);
    assert_ne!(server.addr.port(), 0);
    assert!(TcpListener::bind(server.addr).is_err());
}

#[test]
fn max_connections_rejects_excess() {
    let config = make_server_config(7, Some(2));

    let (server, rx) = TestServer::start(config, 7000);

    // Connect two clients (at limit)
    let _client1 = server.connect();
    let _client2 = server.connect();

    // Drain both InterfaceUp events
    for _ in 0..2 {
        let event = rx.recv_timeout(Duration::from_secs(2)).unwrap();
        assert!(matches!(event, Event::InterfaceUp(_, _, _)));
    }

    server.assert_rejected(&rx);
}

#[test]
fn max_connections_allows_after_disconnect() {
    let config = make_server_config(71, Some(1));

    let (server, rx) = TestServer::start(config, 7100);

    // Connect first client
    let client1 = server.connect();
    let event = rx.recv_timeout(Duration::from_secs(2)).unwrap();
    assert!(matches!(event, Event::InterfaceUp(_, _, _)));

    // Disconnect first client
    drop(client1);

    // Wait for InterfaceDown
    let event = rx.recv_timeout(Duration::from_secs(2)).unwrap();
    assert!(matches!(event, Event::InterfaceDown(_)));

    // Now a new connection should be accepted
    let _client2 = server.connect();
    let event = rx.recv_timeout(Duration::from_secs(2)).unwrap();
    assert!(
        matches!(event, Event::InterfaceUp(_, _, _)),
        "expected InterfaceUp after slot freed, got {:?}",
        event
    );
}

#[test]
fn runtime_max_connections_updates_live() {
    let config = make_server_config(72, None);
    let runtime = Arc::clone(&config.runtime);

    let (server, rx) = TestServer::start(config, 7200);

    let _client1 = server.connect();
    let event = rx.recv_timeout(Duration::from_secs(2)).unwrap();
    assert!(matches!(event, Event::InterfaceUp(_, _, _)));

    {
        let mut runtime = runtime.lock().unwrap();
        runtime.max_connections = Some(1);
    }

    server.assert_rejected(&rx);
}
