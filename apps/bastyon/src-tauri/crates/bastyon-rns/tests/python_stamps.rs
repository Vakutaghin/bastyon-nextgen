// Local interoperability check with the reference implementation. No RNS interfaces.
use lxmf_core::constants::WORKBLOCK_EXPAND_ROUNDS;
use lxmf_rs::{stamper::generate_stamp, tickets};
use std::{process::Command, sync::Arc, time::Instant};

#[test]
#[ignore = "requires RNS_PYTHON with LXMF 1.1.1"]
fn python_stamps_and_trust_tickets() {
    let python = std::env::var("RNS_PYTHON").expect("set RNS_PYTHON");
    for cost in [8u8, 13] {
        let mut timings = Vec::new();
        for sample in 1..=5 {
            let id = [sample + cost; 32];
            let ticket = [sample; 16];
            let started = Instant::now();
            let (stamp, _) =
                generate_stamp(&id, cost, WORKBLOCK_EXPAND_ROUNDS, Arc::default()).unwrap();
            timings.push(started.elapsed().as_micros());
            let trusted = tickets::generate_stamp_from_ticket(&ticket, &id);
            let output = Command::new(&python)
                .args([
                    "-c",
                    r#"
from LXMF import LXMessage
import sys
msg = LXMessage(None, None, destination_hash=b'a'*16, source_hash=b'b'*16)
msg.message_id, msg.stamp, ticket, trusted = map(bytes.fromhex, sys.argv[1:5])
assert msg.validate_stamp(int(sys.argv[5]))
msg.stamp = trusted
assert msg.validate_stamp(32, [ticket]) and msg.stamp_value == LXMessage.COST_TICKET
msg.outbound_ticket = ticket
print(msg.get_stamp().hex())
"#,
                ])
                .args([
                    hex::encode(id),
                    hex::encode(stamp),
                    hex::encode(ticket),
                    hex::encode(trusted),
                    cost.to_string(),
                ])
                .output()
                .unwrap();
            assert!(
                output.status.success(),
                "{}",
                String::from_utf8_lossy(&output.stderr)
            );
            let from_python =
                hex::decode(String::from_utf8(output.stdout).unwrap().trim()).unwrap();
            assert!(tickets::validate_stamp_with_tickets(&from_python, &id, &[&ticket]).is_some());
            assert!(tickets::validate_stamp_with_tickets(&from_python, &id, &[&[0; 16]]).is_none());
        }
        timings.sort_unstable();
        println!("LXMF cost {cost}, generation (us), sorted: {timings:?}");
    }
}
