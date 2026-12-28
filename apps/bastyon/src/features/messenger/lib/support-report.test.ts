import { describe, expect, it } from 'vitest'
import { parseSupportReport } from './support-report'

describe('сведения для поддержки в истории переписки', () => {
  it('распознаёт отдельный отчёт и часть старого отчёта', () => {
    const json = JSON.stringify({ app: { version: '0.9.5' } }, null, 2)
    const message = (part: string) =>
      ['Сведения', '```bastyon-report a1b2c3d4 ' + part, json, '```'].join('\n')
    expect(parseSupportReport(message('1/1'))).toEqual({
      id: 'a1b2c3d4',
      part: 1,
      total: 1,
      body: json,
    })
    expect(parseSupportReport(message('2/3'))).toEqual({
      id: 'a1b2c3d4',
      part: 2,
      total: 3,
      body: json,
    })
  })

  it('обычные сообщения и подделки не принимает', () => {
    expect(parseSupportReport('привет')).toBeNull()
    expect(parseSupportReport('```bastyon-report a1b2c3d4 1/1\n{}\n```')).toBeNull()
    expect(parseSupportReport('x\n```bastyon-report a1b2c3d4 3/2\n{}\n```')).toBeNull()
    expect(parseSupportReport('x\n```bastyon-report a1b2c3d4 1/1\n{}\n``` и ещё текст')).toBeNull()
    expect(parseSupportReport('x\n```bastyon-report a1b2 1/1\n{}\n```')).toBeNull()
  })
})
