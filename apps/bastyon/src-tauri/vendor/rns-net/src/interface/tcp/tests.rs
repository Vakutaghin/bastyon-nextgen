use super::*;
use std::net::TcpListener;
use std::time::Duration;

// Bastyon: keep the ephemeral port bound until the test ends.
fn listen() -> (TcpListener, u16) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let port = listener.local_addr().unwrap().port();
    (listener, port)
}

fn make_config(port: u16) -> TcpClientConfig {
    TcpClientConfig {
        name: format!("test-tcp-{}", port),
        target_host: "127.0.0.1".into(),
        target_port: port,
        interface_id: InterfaceId(1),
        reconnect_wait: Duration::from_millis(100),
        max_reconnect_tries: Some(0),
        connect_timeout: Duration::from_secs(2),
        runtime: Arc::new(Mutex::new(TcpClientRuntime {
            target_host: "127.0.0.1".into(),
            target_port: port,
            reconnect_wait: Duration::from_millis(100),
            max_reconnect_tries: Some(0),
            connect_timeout: Duration::from_secs(2),
        })),
        device: None,
        control: Default::default(),
        retry_initial: false,
    }
}

#[test]
fn recovers_without_node_restart_when_hub_starts_late() {
    let (listener, port) = listen();
    drop(listener);
    let (tx, rx) = crate::event::channel();
    let mut config = make_config(port);
    config.retry_initial = true;
    config.max_reconnect_tries = Some(2);
    config.runtime = Arc::new(Mutex::new(TcpClientRuntime::from_config(&config)));
    let control = config.control.clone();
    let mut pending = start(config, tx).unwrap();
    assert_eq!(
        pending.send_frame(b"offline").unwrap_err().kind(),
        io::ErrorKind::NotConnected
    );
    let _listener = TcpListener::bind(("127.0.0.1", port)).unwrap();
    assert!(matches!(
        rx.recv_timeout(Duration::from_secs(2)).unwrap(),
        Event::InterfaceUp(InterfaceId(1), Some(_), None)
    ));
    control.request_stop();
}

#[test]
fn literal_ipv6_hub_and_close_idle_connection() {
    let listener = TcpListener::bind("[::1]:0").unwrap();
    let mut config = make_config(listener.local_addr().unwrap().port());
    config.target_host = "::1".into();
    let control = config.control.clone();
    let (tx, _rx) = crate::event::channel();
    let _writer = start(config, tx).unwrap();
    let (mut server, _) = listener.accept().unwrap();
    server
        .set_read_timeout(Some(Duration::from_secs(2)))
        .unwrap();
    control.request_stop();
    assert_eq!(server.read(&mut [0]).unwrap(), 0);
}

#[test]
fn connect_to_listener() {
    let (listener, port) = listen();
    let (tx, rx) = crate::event::channel();

    let config = make_config(port);
    let _writer = start(config, tx).unwrap();

    // Accept the connection
    let _server_stream = listener.accept().unwrap();

    // Should receive InterfaceUp event
    let event = rx.recv_timeout(Duration::from_secs(2)).unwrap();
    assert!(matches!(event, Event::InterfaceUp(InterfaceId(1), _, _)));
}

#[test]
fn receive_frame() {
    let (listener, port) = listen();
    let (tx, rx) = crate::event::channel();

    let config = make_config(port);
    let _writer = start(config, tx).unwrap();

    let (mut server_stream, _) = listener.accept().unwrap();

    // Drain the InterfaceUp event
    let _ = rx.recv_timeout(Duration::from_secs(1)).unwrap();

    // Send an HDLC frame from server (>= 19 bytes payload)
    let payload: Vec<u8> = (0..32).collect();
    let framed = hdlc::frame(&payload);
    server_stream.write_all(&framed).unwrap();

    // Should receive Frame event
    let event = rx.recv_timeout(Duration::from_secs(2)).unwrap();
    match event {
        Event::Frame {
            interface_id,
            data,
            rssi: _,
            snr: _,
        } => {
            assert_eq!(interface_id, InterfaceId(1));
            assert_eq!(data, payload);
        }
        other => panic!("expected Frame, got {:?}", other),
    }
}

#[test]
fn send_frame() {
    let (listener, port) = listen();
    let (tx, _rx) = crate::event::channel();

    let config = make_config(port);
    let mut writer = start(config, tx).unwrap();

    let (mut server_stream, _) = listener.accept().unwrap();
    server_stream
        .set_read_timeout(Some(Duration::from_secs(2)))
        .unwrap();

    // Send a frame via writer
    let payload: Vec<u8> = (0..24).collect();
    writer.send_frame(&payload).unwrap();

    // Read from server side
    let expected = hdlc::frame(&payload);
    let mut buf = vec![0; expected.len()];
    server_stream.read_exact(&mut buf).unwrap();
    assert_eq!(buf, expected);
}

#[test]
fn multiple_frames() {
    let (listener, port) = listen();
    let (tx, rx) = crate::event::channel();

    let config = make_config(port);
    let _writer = start(config, tx).unwrap();

    let (mut server_stream, _) = listener.accept().unwrap();

    // Drain InterfaceUp
    let _ = rx.recv_timeout(Duration::from_secs(1)).unwrap();

    // Send multiple frames
    let payloads: Vec<Vec<u8>> = (0..3)
        .map(|i| (0..24).map(|j| j + i * 50).collect())
        .collect();
    for p in &payloads {
        server_stream.write_all(&hdlc::frame(p)).unwrap();
    }

    // Should receive all frames
    for expected in &payloads {
        let event = rx.recv_timeout(Duration::from_secs(2)).unwrap();
        match event {
            Event::Frame { data, .. } => assert_eq!(&data, expected),
            other => panic!("expected Frame, got {:?}", other),
        }
    }
}

#[test]
fn split_across_reads() {
    let (listener, port) = listen();
    let (tx, rx) = crate::event::channel();

    let config = make_config(port);
    let _writer = start(config, tx).unwrap();

    let (mut server_stream, _) = listener.accept().unwrap();

    // Drain InterfaceUp
    let _ = rx.recv_timeout(Duration::from_secs(1)).unwrap();

    // Send frame in two parts
    let payload: Vec<u8> = (0..32).collect();
    let framed = hdlc::frame(&payload);
    let mid = framed.len() / 2;

    server_stream.write_all(&framed[..mid]).unwrap();
    server_stream.flush().unwrap();
    assert!(matches!(
        rx.recv_timeout(Duration::from_millis(50)),
        Err(std::sync::mpsc::RecvTimeoutError::Timeout)
    ));
    server_stream.write_all(&framed[mid..]).unwrap();
    server_stream.flush().unwrap();

    let event = rx.recv_timeout(Duration::from_secs(2)).unwrap();
    match event {
        Event::Frame { data, .. } => assert_eq!(data, payload),
        other => panic!("expected Frame, got {:?}", other),
    }
}

#[test]
fn reconnect_on_close() {
    let (listener, port) = listen();
    let (tx, rx) = crate::event::channel();

    let config = make_config(port);
    let runtime = Arc::clone(&config.runtime);
    runtime.lock().unwrap().max_reconnect_tries = Some(1);
    let _writer = start(config, tx).unwrap();

    // Accept first connection and immediately close it
    let (server_stream, _) = listener.accept().unwrap();

    // Drain InterfaceUp
    let _ = rx.recv_timeout(Duration::from_secs(1)).unwrap();

    drop(server_stream);

    // Should get InterfaceDown
    let event = rx.recv_timeout(Duration::from_secs(2)).unwrap();
    assert!(matches!(event, Event::InterfaceDown(InterfaceId(1))));

    // Bastyon: bound the wait for reconnect and stop retries before teardown.
    let event = rx.recv_timeout(Duration::from_secs(2)).unwrap();
    assert!(matches!(event, Event::InterfaceUp(InterfaceId(1), _, _)));
    runtime.lock().unwrap().max_reconnect_tries = Some(0);
    let _server_stream2 = listener.accept().unwrap();
}

#[test]
fn socket_options() {
    let (listener, port) = listen();

    let stream = try_connect(&make_config(port)).unwrap();
    let _server = listener.accept().unwrap();

    // Bastyon: Darwin returns a nonzero bit mask, not necessarily 1.
    assert!(stream.nodelay().unwrap(), "TCP_NODELAY is disabled");
}

#[test]
fn connect_timeout() {
    // Bastyon: verify the runtime timeout without routing to a remote address.
    let (_listener, port) = listen();
    let config = make_config(port);
    config.runtime.lock().unwrap().connect_timeout = Duration::ZERO;
    assert_eq!(
        try_connect(&config).unwrap_err().kind(),
        io::ErrorKind::InvalidInput
    );
    config.runtime.lock().unwrap().connect_timeout = Duration::from_millis(500);
    try_connect(&config).unwrap();

    // A bound socket with no listener keeps the failing endpoint local and reserved.
    let socket = socket2::Socket::new(socket2::Domain::IPV4, socket2::Type::STREAM, None).unwrap();
    let addr = std::net::SocketAddr::from(([127, 0, 0, 1], 0));
    socket.bind(&addr.into()).unwrap();
    let mut config = config;
    config.target_port = socket.local_addr().unwrap().as_socket().unwrap().port();
    let start = std::time::Instant::now();
    assert!(try_connect(&config).is_err());
    assert!(start.elapsed() < Duration::from_secs(5));
}
