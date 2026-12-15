import { describe, it, expect } from 'vitest'
import { profileSite, profileCover } from './metadata'

const person = { address: 'PAuthor', name: 'Studio', id: 1, hash: 'test' }
describe('Поля профиля', () => {
  it('сайт и обложка из настроек имеют приоритет над старыми полями', () => {
    const p = {
      ...person,
      b: JSON.stringify({ url: 'old.example.org', image: 'https://old.example.org/cover' }),
    }
    expect(profileSite(p)).toBe('https://old.example.org')
    expect(profileCover(p)).toBe('https://old.example.org/cover')
    expect(profileSite({ ...p, s: 'https://example.org/path?q=1' })).toBe(
      'https://example.org/path?q=1'
    )
    expect(profileCover({ ...p, accSet: { cover: 'https://example.org/c' } })).toBe(
      'https://example.org/c'
    )
  })
  it('поврежденные поля и ссылки с неподходящей схемой пропускаются', () => {
    expect(profileSite({ ...person, b: '{' })).toBeNull()
    expect(profileSite({ ...person, b: '{"site":123}' })).toBeNull()
    expect(profileSite({ ...person, s: 'javascript:void(0)' })).toBeNull()
    expect(profileCover({ ...person, accSet: { cover: 'data:text/plain,abc' } })).toBeNull()
  })
})
