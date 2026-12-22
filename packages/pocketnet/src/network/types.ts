export type RpcOptions = {
  node?: string
  cache?: boolean
  fastvideo?: boolean
  ex?: boolean
  /** Требуется ли авторизация (подпись запроса) */
  auth?: boolean
  /** Сессия для подписи */
  session?: string
  /** Таймаут запроса, мс (по умолчанию 30 000). */
  timeout?: number
  /**
   * Не перебирать ноды при ошибке — только одна попытка на одном сервере.
   * Для неидемпотентных запросов (sendrawtransactionwithmessage).
   */
  noFailover?: boolean
  /**
   * Сколько ответов «нода не успела» (HTTP-500 с timeout) терпеть, прежде чем
   * сдаться; по умолчанию 2. 1 — для пробных запросов, у которых есть свой
   * запасной путь (лента на редком языке).
   */
  nodeTimeouts?: number
  [key: string]: unknown
}

export type T_RpcRequestParams = {
  method: string
  parameters: unknown[]
  cachehash?: string
  options?: RpcOptions
  state?: number
  /** Подпись запроса (добавляется автоматически если auth: true) */
  signature?: unknown
}
