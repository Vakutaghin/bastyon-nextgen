//! Isolated 50 MB fixture. Run on a disposable profile, before/after on the same device.
use bastyon_rns::{
    node::Runtime,
    types::{parse_hash, Download, IfaceConfig, StartOptions},
};
use std::io::Read;
fn main() {
    let a: Vec<_> = std::env::args().collect();
    let dest = &a[3];
    let rt = Runtime::start(
        StartOptions {
            identity: (0..64).collect(),
            display_name: "lab".into(),
            interfaces: vec![IfaceConfig::Tcp {
                host: a[1].clone(),
                port: a[2].parse().unwrap(),
            }],
            propagation_node: None,
        },
        std::env::current_dir().unwrap().join(&a[4]),
        |_| {},
    )
    .unwrap();
    let path = "/file/big.bin";
    let h = rt.handle();
    let file = if a[4] == "before" {
        let Download::File { data, .. } = h.download(parse_hash(dest).unwrap(), path).unwrap()
        else {
            panic!()
        };
        std::fs::write("baseline.bin", data).unwrap();
        "baseline.bin".into()
    } else {
        let r=h.nomad(serde_json::json!({"op":"download","owner":rt.started().identity_hash,"node":dest,"path":path,"token":"bench"})).unwrap();
        r["path"].as_str().unwrap().to_owned()
    };
    let mut input = std::fs::File::open(file).unwrap();
    let mut buf = [0; 65536];
    let mut pos = 0;
    loop {
        let n = input.read(&mut buf).unwrap();
        if n == 0 {
            break;
        }
        for b in &buf[..n] {
            assert_eq!(*b, (pos % 250) as u8);
            pos += 1;
        }
    }
    assert_eq!(pos, 50_000_000);
    println!(
        "{} verified {}",
        a[4],
        std::fs::read_to_string("/proc/self/status")
            .unwrap()
            .lines()
            .find(|l| l.starts_with("VmHWM:"))
            .unwrap()
    );
    rt.stop();
}
