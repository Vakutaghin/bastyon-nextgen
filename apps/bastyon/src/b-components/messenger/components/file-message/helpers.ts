export const iconForMime = (mime?: string, name?: string): string => {
  const m = (mime || '').toLowerCase()
  const ext = (name || '').toLowerCase().split('.').pop() || ''

  if (m.startsWith('image/') || ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg'].includes(ext))
    return '🖼️'
  if (m.startsWith('video/') || ['mp4', 'mov', 'mkv', 'avi', 'webm'].includes(ext)) return '🎬'
  if (m.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'flac', 'aac', 'm4a'].includes(ext))
    return '🎵'
  if (m.includes('pdf') || ext === 'pdf') return '📕'
  if (
    m.includes('zip') ||
    m.includes('rar') ||
    m.includes('compress') ||
    m.includes('tar') ||
    m.includes('7z')
  )
    return '🗜️'
  if (['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2'].includes(ext)) return '🗜️'
  if (
    m.includes('word') ||
    m.includes('excel') ||
    m.includes('powerpoint') ||
    m.includes('sheet') ||
    m.includes('document')
  )
    return '📊'
  if (['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'ods'].includes(ext)) return '📊'
  if (m.startsWith('text/') || ['txt', 'md', 'rtf', 'csv', 'log'].includes(ext)) return '📝'
  if (
    m.includes('json') ||
    m.includes('xml') ||
    m.includes('javascript') ||
    m.includes('typescript')
  )
    return '🧾'
  if (
    [
      'js',
      'ts',
      'tsx',
      'jsx',
      'json',
      'xml',
      'html',
      'css',
      'py',
      'rb',
      'go',
      'rs',
      'java',
      'c',
      'cpp',
      'h',
    ].includes(ext)
  )
    return '🧾'
  return '📄'
}
