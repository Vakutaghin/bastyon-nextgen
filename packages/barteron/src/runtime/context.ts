import { createResourceFetch } from '../api/resources'
import { type ShallowRef, inject, type InjectionKey } from 'vue'

export const draftGuardKey: InjectionKey<
  ShallowRef<
    | {
        dirty: () => boolean
        confirm: () => Promise<boolean>
      }
    | undefined
  >
> = Symbol('draft-guard')

export const rootKey: InjectionKey<HTMLElement> = Symbol('barteron-root')

export function usePortal() {
  return inject(rootKey, null) ?? document.body
}

// Only the embedded entry sets this context. Standalone keeps its own storage,
// document, and transport defaults. There is one active visit per window.
export const embedded: { fetch?: typeof fetch } = {}
export const localTransport: { standalone?: boolean; tunnel?: typeof fetch } = {}
const webFetch = createResourceFetch((input, init) => fetch(input, init))
// Capture at queue time, so a delayed search cannot borrow another visit.
export const marketFetch = () => embedded.fetch ?? localTransport.tunnel ?? webFetch
