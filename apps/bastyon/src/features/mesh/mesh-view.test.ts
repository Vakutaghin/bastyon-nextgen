import { expect, it } from 'vitest'
import { initialTab, readView, saveView } from './mesh-view'

it('prioritises deep links, saved tabs and running networks in that order', () => {
  expect(initialTab('meshcore', 'reticulum', true, true, 'idle', 'idle')).toBe('meshcore')
  expect(initialTab(null, 'reticulum', true, false, 'connected', 'idle')).toBe('reticulum')
  expect(initialTab('reticulum', 'reticulum', false, false, 'idle', 'connected')).toBe('meshcore')
  expect(initialTab('bad', null, true, true, 'idle', 'idle')).toBe('reticulum')
  expect(initialTab(null, null, true, false, 'connected', 'connected')).toBe('meshtastic')
})

it('separates selected networks from chat filters and other accounts', () => {
  saveView('accountA', 'tab', 'reticulum')
  saveView('accountA', 'filter', 'mesh')
  saveView('accountB', 'filter', 'bastyon')
  expect(readView('accountA', 'filter')).toBe('mesh')
  expect(readView('accountA', 'tab')).toBe('reticulum')
  expect(readView('accountB', 'tab')).toBeNull()
  expect(readView('accountB', 'filter')).toBe('bastyon')
  expect(readView(null, 'filter')).toBeNull()
})
