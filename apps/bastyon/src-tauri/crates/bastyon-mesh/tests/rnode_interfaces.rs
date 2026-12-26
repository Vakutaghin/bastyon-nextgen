//! Transport experiment only. Also built directly with rustc --test for Android.
//! Use the application's KISS decoder, without pulling in the Unix-only RNode driver.
#[allow(dead_code)]
#[path = "../../../vendor/rns-net/src/kiss.rs"]
mod kiss;
#[allow(dead_code)]
#[path = "../../../vendor/rns-net/src/rnode_kiss.rs"]
mod rnode_kiss;

use rnode_kiss::{
    detect_request, rnode_command, rnode_data_frame, RNodeDecoder, RNodeEvent, CMD_FW_VERSION,
};
use std::io::{self, Read, Write};

#[cfg(windows)]
mod adapter {
    use super::*;
    use std::os::windows::io::{FromRawHandle, IntoRawHandle};

    // Virtual serial link at the ReadFile/WriteFile boundary. No system-wide
    // COM registration, SetupAPI enumeration, DCB settings or modem control.
    pub fn pair() -> (impl Read, impl Write, impl Read, impl Write) {
        let (rx, notify) = io::pipe().unwrap();
        let (receive, tx) = io::pipe().unwrap();
        // SAFETY: move each owned synchronous pipe handle exactly once. The
        // reader and writer are only used in their respective directions.
        let reader = unsafe { serialport::COMPort::from_raw_handle(rx.into_raw_handle()) };
        let writer = unsafe { serialport::COMPort::from_raw_handle(tx.into_raw_handle()) };
        (reader, writer, receive, notify)
    }
}

#[cfg(unix)]
mod adapter {
    use super::*;
    use std::os::unix::net::UnixStream;
    use std::time::Duration;

    // UART GATT double. Explicit subscription, one write/notification per
    // ATT payload. Use a tiny limit to force fragmentation inside escapes.
    struct Characteristic {
        stream: UnixStream,
        enabled: bool,
        values: Vec<Vec<u8>>,
    }

    impl Characteristic {
        fn new(stream: &UnixStream, enabled: bool) -> Self {
            Self {
                stream: stream.try_clone().unwrap(),
                enabled,
                values: Vec::new(),
            }
        }
        fn subscribe(&mut self, allowed: bool) -> io::Result<()> {
            self.enabled = allowed;
            if !allowed {
                return Err(io::ErrorKind::PermissionDenied.into());
            }
            Ok(())
        }
    }

    impl Write for Characteristic {
        fn write(&mut self, value: &[u8]) -> io::Result<usize> {
            if !self.enabled {
                return Err(io::ErrorKind::NotConnected.into());
            }
            let chunk = &value[..value.len().min(3)];
            self.stream.write_all(chunk)?;
            self.values.push(chunk.to_vec());
            Ok(chunk.len())
        }
        fn flush(&mut self) -> io::Result<()> {
            Ok(())
        }
    }

    #[test]
    fn interfaces_ble_requires_subscription_and_splits_notifications() {
        let (mut node, radio) = UnixStream::pair().unwrap();
        let mut notify = Characteristic::new(&radio, false);
        assert_eq!(
            notify.subscribe(false).unwrap_err().kind(),
            io::ErrorKind::PermissionDenied
        );
        assert_eq!(
            notify.write(DATA).unwrap_err().kind(),
            io::ErrorKind::NotConnected
        );
        notify.subscribe(true).unwrap();
        notify.write_all(DATA).unwrap();
        assert_eq!(notify.values, [&DATA[..3], &DATA[3..6], &DATA[6..]]);
        let mut bytes = [0; DATA.len()];
        node.read_exact(&mut bytes).unwrap();
        assert_eq!(&bytes, DATA);
        drop(node);
        assert!(notify.write_all(DATA).is_err());
    }

    pub fn pair() -> (impl Read, impl Write, impl Read, impl Write) {
        // Same full-duplex boundary as RnodeUsbBridge on Android.
        let (node, radio) = UnixStream::pair().unwrap();
        for stream in [&node, &radio] {
            stream
                .set_read_timeout(Some(Duration::from_secs(2)))
                .unwrap();
        }
        let tx = Characteristic::new(&node, true);
        let mut notify = Characteristic::new(&radio, false);
        notify.subscribe(true).unwrap();
        (node, tx, radio, notify)
    }
}

// Detect alone isn't a version. Never enable the data path with just one
// response, or infer compatibility from the major version of an unknown board.
#[derive(Default)]
struct Probe {
    detected: bool,
    version: Option<(u8, u8)>,
    packets: Vec<Vec<u8>>,
}

impl Probe {
    fn receive(&mut self, event: RNodeEvent) {
        match event {
            RNodeEvent::Detected(ok) => self.detected = ok,
            RNodeEvent::FirmwareVersion { major, minor } => self.version = Some((major, minor)),
            RNodeEvent::DataFrame { index: 0, data } if self.detected && self.version.is_some() => {
                self.packets.push(data);
            }
            _ => {}
        }
    }
}

// Literal bytes on the device side keep the wire assertions independent
// from the encoder. 1.74 is the firmware fixture in rns-net's PTY tests.
const DETECT: &[u8] = &[0xc0, 0x08, 0x46, 0xc0];
const VERSION: &[u8] = &[0xc0, 0x50, 1, 74, 0xc0];
const DATA: &[u8] = &[0xc0, 0, 0xdb, 0xdc, 0xdb, 0xdd, 7, 0xc0];

fn run_session(replies: &[&[u8]], read_size: usize) -> Probe {
    let (mut rx, mut tx, mut receive, mut notify) = adapter::pair();
    tx.write_all(&detect_request()).unwrap();
    tx.write_all(&rnode_command(CMD_FW_VERSION, &[0])).unwrap();
    let mut request = [0; 8];
    receive.read_exact(&mut request).unwrap();
    assert_eq!(request, [0xc0, 8, 0x73, 0xc0, 0xc0, 0x50, 0, 0xc0]);

    for bytes in replies {
        notify.write_all(bytes).unwrap();
    }
    let mut decoder = RNodeDecoder::new();
    let mut probe = Probe::default();
    let mut buf = vec![0; read_size];
    let mut remaining: usize = replies.iter().map(|r| r.len()).sum();
    while remaining > 0 {
        let n = rx.read(&mut buf).unwrap();
        assert!(n > 0);
        remaining -= n;
        for event in decoder.feed(&buf[..n]) {
            probe.receive(event);
        }
    }
    if !probe.packets.is_empty() {
        tx.write_all(&rnode_data_frame(0, &probe.packets[0]))
            .unwrap();
        let mut echo = [0; DATA.len()];
        receive.read_exact(&mut echo).unwrap();
        assert_eq!(echo, DATA);
    }
    drop(notify);
    drop(receive);
    match rx.read(&mut buf) {
        Ok(0) => {}
        Err(e)
            if matches!(
                e.kind(),
                io::ErrorKind::BrokenPipe | io::ErrorKind::ConnectionReset
            ) => {}
        other => panic!("expected disconnect, got {other:?}"),
    }
    probe
}

#[test]
fn interfaces_detect_version_and_escape_across_reads() {
    for size in [1, 2, 3, 7, 64] {
        let probe = run_session(&[DETECT, VERSION, DATA, DATA], size);
        assert_eq!(probe.version, Some((1, 74)));
        assert_eq!(probe.packets, vec![vec![0xc0, 0xdb, 7]; 2]);
    }
}

#[test]
fn interfaces_require_both_replies() {
    assert!(run_session(&[DETECT, DATA], 1).packets.is_empty());
    assert!(run_session(&[VERSION, DATA], 2).packets.is_empty());
    let wrong = &[0xc0, 8, 0x73, 0xc0];
    assert!(run_session(&[wrong, VERSION, DATA], 3).packets.is_empty());
    let other = run_session(&[DETECT, &[0xc0, 0x50, 2, 7, 0xc0]], 1);
    assert_eq!(other.version, Some((2, 7)));
}

#[test]
fn interfaces_reconnect_discards_partial_commands_and_frames() {
    let cut = run_session(&[DETECT, &VERSION[..3]], 1);
    assert_eq!(cut.version, None);
    let cut = run_session(&[DETECT, VERSION, &DATA[..5]], 2);
    assert!(cut.packets.is_empty());
    let fresh = run_session(&[&DATA[5..], DATA, VERSION, DETECT, DATA], 1);
    assert_eq!(fresh.packets, [vec![0xc0, 0xdb, 7]]);
}
