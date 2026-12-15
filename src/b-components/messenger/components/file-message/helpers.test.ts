import { describe, it, expect } from 'vitest'
import { iconForMime } from './helpers'

describe('iconForMime', () => {
  it('returns image icon for image mimes and extensions', () => {
    expect(iconForMime('image/png')).toBe('🖼️')
    expect(iconForMime('image/jpeg')).toBe('🖼️')
    expect(iconForMime(undefined, 'photo.JPG')).toBe('🖼️')
  })

  it('returns audio/video icons accordingly', () => {
    expect(iconForMime('audio/mpeg')).toBe('🎵')
    expect(iconForMime('video/mp4')).toBe('🎬')
    expect(iconForMime(undefined, 'movie.mkv')).toBe('🎬')
  })

  it('returns archive icon for zip and friends', () => {
    expect(iconForMime('application/zip')).toBe('🗜️')
    expect(iconForMime(undefined, 'src.tar.gz')).toBe('🗜️')
    expect(iconForMime('application/x-7z-compressed')).toBe('🗜️')
  })

  it('returns pdf for pdf', () => {
    expect(iconForMime('application/pdf')).toBe('📕')
    expect(iconForMime(undefined, 'report.PDF')).toBe('📕')
  })

  it('returns code icon for source code files', () => {
    expect(iconForMime(undefined, 'index.ts')).toBe('🧾')
    expect(iconForMime('application/json')).toBe('🧾')
  })

  it('defaults to generic file icon', () => {
    expect(iconForMime()).toBe('📄')
    expect(iconForMime('application/octet-stream', 'data.bin')).toBe('📄')
  })
})
