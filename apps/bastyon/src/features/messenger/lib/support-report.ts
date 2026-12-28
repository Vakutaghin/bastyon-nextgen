// Старые версии отправляли отчёт в одном или нескольких текстовых сообщениях.
// При чтении истории сохраняем компактный вид и номера частей.
const FENCE_TAG = 'bastyon-report'

const REPORT_RE = new RegExp(
  `^[^\\n\`]{0,200}\\n\`\`\`${FENCE_TAG} ([0-9a-f]{8}) (\\d)\\/(\\d)\\n([\\s\\S]+)\\n\`\`\`\\s*$`
)

export interface SupportReportPart {
  /** Номер отчёта: части одного отчёта узнаются по нему. */
  id: string
  part: number
  total: number
  /** Кусок JSON этой части — то, что показывается и копируется. */
  body: string
}

export function parseSupportReport(text: string): SupportReportPart | null {
  if (!text.includes(FENCE_TAG)) return null
  const match = REPORT_RE.exec(text)
  if (!match) return null
  const part = Number(match[2])
  const total = Number(match[3])
  if (part < 1 || part > total) return null
  return { id: match[1]!, part, total, body: match[4]! }
}
