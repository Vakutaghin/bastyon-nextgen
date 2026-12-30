// latest.json релиза (scripts/updater-manifest.mjs): по обновлению на каждую
// систему, только из этого релиза и только с подписью — иначе приложение у
// пользователей отвергло бы манифест.

import { describe, expect, it } from 'vitest'

import { UPDATER_PLATFORMS, composeManifest } from '../../../scripts/updater-manifest.mjs'

const REPO = 'Vakutaghin/bastyon-nextgen'
const TAG = 'v0.9.4'
const url = (file) => `https://github.com/${REPO}/releases/download/${TAG}/${file}`

const ALL = [
  {
    'darwin-aarch64': {
      signature: 'sig-arm\n',
      url: url('_update-macOS-Bastyon-NextGen-0.9.4-Apple-Silicon.app.tar.gz'),
    },
  },
  {
    'darwin-x86_64': {
      signature: 'sig-intel',
      url: url('_update-macOS-Bastyon-NextGen-0.9.4-Intel.app.tar.gz'),
    },
  },
  {
    'linux-x86_64': {
      signature: 'sig-linux',
      url: url('Linux-Bastyon-NextGen-0.9.4-x86_64.AppImage'),
    },
  },
  {
    'windows-x86_64': {
      signature: 'sig-win',
      url: url('Windows-Bastyon-NextGen-0.9.4-x64-setup.exe'),
    },
  },
]

const compose = (fragments) =>
  composeManifest({ tag: TAG, repo: REPO, fragments, pubDate: '2026-10-01T12:00:00Z' })

describe('composeManifest', () => {
  it('версия без «v», ссылка на релиз, по записи на систему', () => {
    const manifest = compose(ALL)
    expect(manifest.version).toBe('0.9.4')
    expect(manifest.notes).toBe(`https://github.com/${REPO}/releases/tag/${TAG}`)
    expect(manifest.pub_date).toBe('2026-10-01T12:00:00Z')
    expect(Object.keys(manifest.platforms).sort()).toEqual([...UPDATER_PLATFORMS].sort())
    expect(manifest.platforms['darwin-aarch64']).toEqual({
      signature: 'sig-arm',
      url: url('_update-macOS-Bastyon-NextGen-0.9.4-Apple-Silicon.app.tar.gz'),
    })
  })

  it('отвергает другой продукт, версию и архитектуру даже с непустым полем подписи', () => {
    expect(() => composeManifest({ tag: 'barteron-v2.0.2' })).toThrow('invalid Bastyon tag')
    const arm = ALL[0]['darwin-aarch64']
    for (const wrong of [
      'Barteron-0.9.4',
      'Bastyon-NextGen-0.9.5',
      'Bastyon-NextGen-0.9.4-Intel',
    ]) {
      const entry = { ...arm, url: arm.url.replace('Bastyon-NextGen-0.9.4', wrong) }
      expect(() => compose([{ 'darwin-aarch64': entry }, ...ALL.slice(1)])).toThrow('expected')
    }
  })

  it('системы не хватает — ошибка, а не неполный манифест', () => {
    expect(() => compose(ALL.slice(1))).toThrow('no update for darwin-aarch64')
  })

  it('без подписи, дважды или файл не из этого релиза — ошибка', () => {
    expect(() => compose([...ALL.slice(1), { 'darwin-aarch64': { url: url('a') } }])).toThrow(
      'no signature'
    )
    expect(() => compose([...ALL, ALL[0]])).toThrow('two updates for darwin-aarch64')
    const foreign = { 'darwin-aarch64': { signature: 's', url: 'https://evil.example/a.tar.gz' } }
    expect(() => compose([...ALL.slice(1), foreign])).toThrow('url outside v0.9.4')
  })
})

describe('отдельный канал Compatible', () => {
  const file = 'Windows-Bastyon-NextGen-Compatible-x64-setup.exe'
  const entry = { 'windows-x86_64': { signature: 'sig', url: url(file) } }
  const build = (fragments) =>
    composeManifest({ tag: TAG, repo: REPO, compatible: true, fragments })

  it('строится независимо от основного и не допускает подмены сборки', () => {
    expect(build([entry]).platforms).toEqual(entry)
    expect(() => build([ALL[3]])).toThrow('expected')
    expect(() => compose([...ALL.slice(0, 3), entry])).toThrow('expected')
    expect(() => build([])).toThrow('no update')
    expect(() => build([entry, ALL[0]])).toThrow('unknown platform')
  })
})
