/**
 * Узкие типы клиента matrix-js-sdk — мы используем меньше 10% его API,
 * полные типы (5к+ строк) импортировать не хочется. Тут описаны только
 * методы, которые трогает `MatrixService` и медиа-сендеры.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type MatrixEventContent = Record<string, any>

export interface MatrixClient {
  sendEvent: (
    roomId: string,
    type: string,
    content: MatrixEventContent,
    txnId?: string
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ) => Promise<any>
  sendStateEvent: (
    roomId: string,
    type: string,
    content: MatrixEventContent,
    stateKey: string
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ) => Promise<any>
  redactEvent: (
    roomId: string,
    eventId: string,
    txnId?: string,
    opts?: { reason?: string }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ) => Promise<any>
  uploadContent: (
    file: Blob | File,
    opts: {
      name?: string
      type?: string
      abortController?: AbortController
      progressHandler?: (info: { loaded: number; total?: number }) => void
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ) => Promise<any>
  mxcUrlToHttp?: (mxcUrl: string) => string | null
  getHomeserverUrl?: () => string
  getAccessToken?: () => string | null
}

export interface SecretsBlock {
  keys: string
  block: number
  v?: number
  version?: number
}
