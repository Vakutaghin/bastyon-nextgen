//! Sideband sense.py: the sensor map itself is packed inside a binary field.
//! The outer signature authenticates the collector, not every reported source.
use super::{msgpack, Value};
use crate::types::LxmfLocation;
use lxmf_core::constants::{FIELD_TELEMETRY, FIELD_TELEMETRY_STREAM};

fn location(bytes: &[u8], source: Option<String>) -> Option<LxmfLocation> {
    if bytes.len() > 32768 {
        return None;
    }
    let sensors = msgpack::unpack_exact(bytes).ok()?;
    let (_, data) = sensors
        .as_map()?
        .iter()
        .find(|(k, _)| k.as_uint() == Some(2))?;
    let [lat, lon, alt, speed, bearing, accuracy, updated] = data.as_array()? else {
        return None;
    };
    for field in [alt, speed, bearing] {
        if field.as_bin()?.len() != 4 {
            return None;
        }
    }
    let latitude_e6 = i32::from_be_bytes(lat.as_bin()?.try_into().ok()?);
    let longitude_e6 = i32::from_be_bytes(lon.as_bin()?.try_into().ok()?);
    let time = updated.as_uint()?;
    if latitude_e6.unsigned_abs() > 90_000_000
        || longitude_e6.unsigned_abs() > 180_000_000
        || !(1..=4_294_967_295).contains(&time)
    {
        return None;
    }
    Some(LxmfLocation {
        source,
        latitude_e6,
        longitude_e6,
        accuracy_cm: u16::from_be_bytes(accuracy.as_bin()?.try_into().ok()?),
        time,
    })
}

pub(super) fn read(fields: &[(Value, Value)]) -> Vec<LxmfLocation> {
    let get = |id: u8| {
        fields
            .iter()
            .find(|(k, _)| k.as_uint() == Some(id.into()))
            .map(|(_, v)| v)
    };
    let mut result = Vec::new();
    if let Some(point) = get(FIELD_TELEMETRY)
        .and_then(Value::as_bin)
        .and_then(|b| location(b, None))
    {
        result.push(point);
    }
    if let Some(stream) = get(FIELD_TELEMETRY_STREAM).and_then(Value::as_array) {
        result.extend(stream.iter().take(256).filter_map(|item| {
            let [source, timestamp, packed, _appearance] = item.as_array()? else {
                return None;
            };
            let source = source.as_bin()?;
            if source.len() != 16 || timestamp.as_number()?.is_sign_negative() {
                return None;
            }
            location(packed.as_bin()?, Some(hex::encode(source)))
        }));
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    // Python msgpack.packb({1:t, 2:[struct.pack("!i",...), ..., struct.pack("!H",1234),t]})
    const A: &str = "8201ce6553f1000297c40400000000c404ffeced30c40400000000c40400000000c40400000000c40204d2ce6553f100";
    const B: &str = "8201ce6553f1010297c40400000000c40400000000c40400000000c40400000000c40400000000c40204d2ce6553f101";

    #[test]
    fn sideband_direct_and_stream() {
        let entry = |hex: &str| {
            Value::Array(vec![
                Value::Bin(vec![1; 16]),
                Value::UInt(1700000001),
                Value::Bin(hex::decode(hex).unwrap()),
                Value::Nil,
            ])
        };
        let points = read(&[
            (Value::UInt(2), Value::Bin(hex::decode(A).unwrap())),
            (
                Value::UInt(3),
                Value::Array(vec![entry(B), Value::Nil, entry(A)]),
            ),
        ]);
        assert_eq!(points.len(), 3);
        assert_eq!(
            points[0],
            LxmfLocation {
                source: None,
                latitude_e6: 0,
                longitude_e6: -1250000,
                accuracy_cm: 1234,
                time: 1700000000
            }
        );
        assert_eq!(points[1].source, Some("01".repeat(16)));
        assert_eq!(points[1].longitude_e6, 0);
        assert_eq!(points[2].time, 1700000000);
    }

    #[test]
    fn absent_malformed_or_outside_earth() {
        for hex in [
            "80",
            "8102c0",
            "c6ffffffff",
            &A.replace("ffeced30", "80000000"),
            &A.replace("00000000", "056c8cc0"),
            &A[..80],
        ] {
            assert!(location(&hex::decode(hex).unwrap(), None).is_none());
        }
    }
}
