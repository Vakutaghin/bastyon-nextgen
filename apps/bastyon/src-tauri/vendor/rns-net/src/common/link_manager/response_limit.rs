// Apply the same cap to streamed files and pages. Match rns-core's per-resource
// limit across all segments, including metadata and decompressed bytes.
use rns_core::constants::RESOURCE_AUTO_COMPRESS_MAX_SIZE as MAX;
use rns_core::resource::{ResourceAction, ResourceAdvertisement, ResourceError};

pub(super) fn size(data: &[u8], metadata: &Option<Vec<u8>>) -> usize {
    data.len()
        .saturating_add(metadata.as_ref().map_or(0, |m| m.len().saturating_add(3)))
}

pub(super) fn remaining(adv: &ResourceAdvertisement, used: usize, sdu: usize) -> Option<usize> {
    if adv.data_size > MAX as u64
        || adv.transfer_size > MAX as u64
        || adv.num_parts > (MAX.div_ceil(sdu.max(1)) + 1) as u64
    {
        return None;
    }
    (adv.data_size as usize).checked_sub(used)
}

pub(super) fn fits(used: usize, data: &[u8], metadata: &Option<Vec<u8>>, declared: u64) -> bool {
    used.checked_add(size(data, metadata))
        .is_some_and(|n| n <= MAX && n as u64 <= declared)
}

pub(super) fn reject(hash: Vec<u8>) -> Vec<ResourceAction> {
    vec![
        ResourceAction::SendCancelReceiver(hash),
        ResourceAction::Failed(ResourceError::TooLarge),
    ]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bounded_after_assembly() {
        assert!(fits(MAX - 3, &[0; 2], &None, MAX as u64));
        assert!(fits(MAX - 2, &[0; 2], &None, MAX as u64));
        assert!(!fits(MAX - 1, &[0; 2], &None, MAX as u64));
        assert!(!fits(3, &[0; 2], &None, 4));
        assert!(!fits(3, &[], &Some(vec![0]), 6));
        assert!(!fits(usize::MAX, &[0], &None, u64::MAX));
    }
}
