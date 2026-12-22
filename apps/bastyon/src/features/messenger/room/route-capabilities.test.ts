import { describe, it, expect } from 'vitest'
import type { ActiveMeshRoute } from '../store/messenger-store/use-mesh-routes'
import type { Message } from '../types'
import { routeCapabilities, withQuote, canReactOnRoute } from './route-capabilities'
import { utf8Length } from '@/mesh/bytes'
import { splitForMesh } from '@/mesh/text'
import { fitsLxmf, writeRelation, readRelation, mtLimit } from '@/mesh/relations'

describe('available actions in a routed room', () => {
  for (const net of ['meshcore', 'meshtastic', 'lxmf'] as const) {
    const route = {
      net,
      nets: [net],
      meshId: 'mesh:1',
      blocked: false,
      viaMesh: true,
      forced: false,
      online: false,
    }
    const target = {
      chatId: 'mesh:1',
      transport: net,
      meshReplyable: net !== 'meshcore',
    } as Message
    it(net + ' exposes only compatible actions and counts bytes', () => {
      const options = routeCapabilities(route, target)
      expect(options.media).toBe(net === 'lxmf')
      expect(options.pkoin).toBe(false)
      expect(options.matrix).toBe(false)
      expect(options.reply).toBe(net === 'meshcore' ? 'quote' : 'native')
      expect(canReactOnRoute(route, '!chat', target)).toBe(net !== 'meshcore')
      expect(canReactOnRoute(route, '!chat', { ...target, chatId: 'mesh:2' })).toBe(false)
      expect(canReactOnRoute(route, '!chat', { ...target, id: '$old', transport: 'matrix' })).toBe(
        false
      )
      expect(routeCapabilities(route, { ...target, meshReplyable: false }).reply).toBe('quote')
      const text = 'Я'.repeat(Math.floor(options.limit / 2) + 1)
      const parts = splitForMesh(text, options.limit)!
      expect(parts).toHaveLength(2)
      expect(parts.every((p) => utf8Length(p) <= options.limit)).toBe(true)
    })
  }
  it('protects metadata, Cyrillic and service fields', () => {
    const target = 'ab'.repeat(32)
    const relation = { kind: 'reply' as const, target }
    const custom = writeRelation(relation, { kind: 'bastyon.binding/1', data: '{"v":1}' })!
    expect(readRelation(custom)).toEqual(relation)
    expect(JSON.parse(custom.data).v).toBe(1)
    expect(readRelation({ ...custom, data: '{}' })).toBeUndefined()
    expect(fitsLxmf('', [], { ...custom, data: 'я'.repeat(2049) })).toBe(false)
    expect(
      fitsLxmf('', [
        { kind: 'file', name: 'ф'.repeat(50000), data: new Uint8Array(900000), mime: 'text/plain' },
      ])
    ).toBe(false)
    expect(mtLimit(true, true)).toBe(190)
    expect(withQuote({ text: 'one\ntwo' } as Message, 'new')).toBe('> one two\nnew')
    expect(routeCapabilities({ blocked: true } as ActiveMeshRoute).media).toBe(false)
  })
})
