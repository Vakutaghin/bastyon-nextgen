import { t } from '@/i18n'
import { formatFileSize } from '@/helpers/common/format-file-size'
import type { SourceCounts } from './ipfs-node'

export function sourceText(counts: SourceCounts): string {
  return (
    t('header.ipfsProviders', { n: counts.providers }) +
    (counts.nearby === undefined ? '' : ' · ' + t('header.ipfsNearby', { n: counts.nearby }))
  )
}

export function transferText(
  done: number,
  total: number,
  since: number,
  counts: SourceCounts
): string {
  const elapsed = Date.now() - since
  const progress = t('header.ipfsWebProgress', {
    done: formatFileSize(done),
    total: formatFileSize(total),
  })
  const rate =
    elapsed > 0 && done > 0
      ? ' · ' + t('header.ipfsRate', { speed: formatFileSize(Math.round((done * 1000) / elapsed)) })
      : ''
  return progress + rate + ' · ' + sourceText(counts)
}
