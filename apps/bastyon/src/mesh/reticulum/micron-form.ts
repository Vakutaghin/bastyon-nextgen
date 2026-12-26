import type { MicronPart, MicronLine } from './micron'

/** Значения полей формы на странице: имя → текст (у флажков — значения через запятую). */
export type MicronForm = Record<string, string>

/**
 * Данные запроса для ссылки с полями: `field_имя` — значения полей (все при
 * `*`), `var_имя` — из `имя=значение`. Как NomadNet (Browser.handle_link).
 */
export function micronRequestData(fields: string[], form: MicronForm): Record<string, string> {
  const data: Record<string, string> = {}
  const all = fields.includes('*')
  const wanted = new Set<string>()
  for (const f of fields) {
    if (f.includes('=')) {
      const eq = f.split('=')
      if (eq.length === 2) data[`var_${eq[0]}`] = eq[1]!
    } else if (f !== '*') {
      wanted.add(f)
    }
  }
  for (const [name, value] of Object.entries(form)) {
    if (all || wanted.has(name)) data[`field_${name}`] = value
  }
  return data
}

/** Начальные значения полей страницы (текст, отмеченные флажки и переключатели). */
export function micronDefaults(lines: MicronLine[]): MicronForm {
  const form: MicronForm = Object.create(null)
  for (const line of lines) {
    const parts = line.kind === 'table' ? line.rows.flat(2) : line.kind === 'text' ? line.parts : []
    for (const p of parts) {
      if (p.kind === 'field') form[p.name] = p.value
      else if (p.kind === 'check' && p.checked) {
        form[p.name] = p.radio || !form[p.name] ? p.value : `${form[p.name]},${p.value}`
      }
    }
  }
  return form
}

type CheckPart = Extract<MicronPart, { kind: 'check' }>

/** Отмечен ли флажок или переключатель. */
export function isMicronChecked(form: MicronForm, p: CheckPart): boolean {
  const current = form[p.name]
  if (current === undefined || current === '') return false
  return p.radio ? current === p.value : current.split(',').includes(p.value)
}

/** Отметить или снять флажок (у флажков значения копятся через запятую). */
export function setMicronChecked(form: MicronForm, p: CheckPart, on: boolean): void {
  if (p.radio) {
    if (on) form[p.name] = p.value
    return
  }
  const values = (form[p.name] ?? '').split(',').filter((v) => v && v !== p.value)
  if (on) values.push(p.value)
  form[p.name] = values.join(',')
}
