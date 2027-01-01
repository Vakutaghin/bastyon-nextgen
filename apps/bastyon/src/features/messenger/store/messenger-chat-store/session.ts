import { matrixService } from '../../services/matrix-service'
import type { ChatContext } from './types'

// Capture before queueing. A reset invalidates even a logout/login to the same account.
export function chatSession(ctx: ChatContext) {
  const generation = ctx.session?.()
  const owner = ctx.authStore?.address
  const user = matrixService.getClient()?.getUserId?.()
  const current = () =>
    generation === ctx.session?.() &&
    owner === ctx.authStore?.address &&
    (!user || user === matrixService.getClient()?.getUserId?.())
  const check = () => {
    if (!current()) throw new Error('Chat session changed')
  }
  return { current, check, user }
}
