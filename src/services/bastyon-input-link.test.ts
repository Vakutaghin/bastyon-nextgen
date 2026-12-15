import { describe, it, expect } from 'vitest'
import { parseBastyonInput } from './bastyon-input-link'

describe('parseBastyonInput', () => {
  describe('profile by @name', () => {
    it('parses https URL with /@name', () => {
      expect(parseBastyonInput('https://bastyon.com/@alice')).toEqual({
        kind: 'profile',
        userName: 'alice',
      })
    })

    it('parses pocketnet.app variant', () => {
      expect(parseBastyonInput('https://pocketnet.app/@bob')).toEqual({
        kind: 'profile',
        userName: 'bob',
      })
    })

    it('parses bastyon:// scheme', () => {
      expect(parseBastyonInput('bastyon://@carol')).toEqual({
        kind: 'profile',
        userName: 'carol',
      })
    })

    it('parses host-only short form', () => {
      expect(parseBastyonInput('bastyon.com/@dave')).toEqual({
        kind: 'profile',
        userName: 'dave',
      })
    })

    it('разбирает имя с кириллицей и прежнюю ссылку автора', () => {
      expect(parseBastyonInput('bastyon.com/@Маяк')).toEqual({ kind: 'profile', userName: 'Маяк' })
      const address = 'P' + 'A'.repeat(33)
      expect(parseBastyonInput('bastyon://author?address=' + address)).toEqual({
        kind: 'profile',
        userName: address,
      })
      expect(parseBastyonInput('bastyon.com/search?q=orbit')).toEqual({
        kind: 'search',
        query: 'orbit',
        tagMode: false,
      })
    })

    it('rejects empty @name', () => {
      expect(parseBastyonInput('https://bastyon.com/@')).toBe(null)
    })
  })

  describe('profile by address', () => {
    it('parses /<Pxxx…> as profile', () => {
      const addr = 'PJT7eTrGXD9uCF2QmRmdDJtCBA1R68TRf2'
      expect(parseBastyonInput(`https://bastyon.com/${addr}`)).toEqual({
        kind: 'profile',
        userName: addr,
      })
    })

    it('does not match non-address path', () => {
      expect(parseBastyonInput('https://bastyon.com/random')).toBe(null)
    })
  })

  describe('search via ?ss', () => {
    it('parses /?ss=query', () => {
      expect(parseBastyonInput('https://bastyon.com/?ss=blockchain')).toEqual({
        kind: 'search',
        query: 'blockchain',
        tagMode: false,
      })
    })

    it('parses /?sst=tag1 tag2 as tag search', () => {
      expect(parseBastyonInput('https://bastyon.com/?sst=crypto%20bitcoin')).toEqual({
        kind: 'search',
        query: '#crypto #bitcoin',
        tagMode: true,
      })
    })

    it('keeps hash prefix when already present', () => {
      expect(parseBastyonInput('https://bastyon.com/?sst=%23one+two')).toEqual({
        kind: 'search',
        query: '#one #two',
        tagMode: true,
      })
    })
  })

  it('открывает пост, видео и ссылку на ответ целиком', () => {
    const id = 'a'.repeat(64),
      comment = 'b'.repeat(64),
      parent = 'c'.repeat(64)
    for (const url of [
      'bastyon://post?s=' + id,
      'https://forta.chat/post?s=' + id,
      'pocketnet.app/index?v=' + id,
      'https://bastyon.com/post/' + id,
    ]) {
      expect(parseBastyonInput(url)).toEqual({ kind: 'post', path: '/post/' + id })
    }
    expect(
      parseBastyonInput(
        'https://bastyon.com/post?s=' + id + '&commentid=' + comment + '&parentid=' + parent
      )
    ).toEqual({
      kind: 'post',
      path: '/post/' + id + '?commentid=' + comment + '&parentid=' + parent,
    })
    expect(parseBastyonInput('https://bastyon.com.invalid/post?s=' + id)).toBeNull()
  })

  describe('not a Bastyon URL', () => {
    it('rejects plain word', () => {
      expect(parseBastyonInput('hello')).toBe(null)
    })

    it('rejects empty / whitespace', () => {
      expect(parseBastyonInput('')).toBe(null)
      expect(parseBastyonInput('   ')).toBe(null)
    })

    it('rejects unrelated host', () => {
      expect(parseBastyonInput('https://example.com/@alice')).toBe(null)
    })

    it('rejects malformed post IDs', () => {
      expect(parseBastyonInput('https://bastyon.com/post?s=abc')).toBe(null)
      expect(parseBastyonInput('https://bastyon.com/index?v=abc')).toBe(null)
    })
  })
})
