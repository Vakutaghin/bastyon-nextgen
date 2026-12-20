import { RadioError, radioErrorFrom } from '../radio/types'

// A missing command can come from the webview bridge, the desktop module or JNI.
// Never retry via the old sync entry point: it could purge before the DB commit.
export async function confirmedCommand(run: () => Promise<void>): Promise<void> {
  try {
    await run()
  } catch (cause) {
    const error = radioErrorFrom(cause)
    if (
      error.code === 'unknown_command' ||
      error.code === 'mesh_module_outdated' ||
      (cause != null &&
        typeof cause === 'object' &&
        'code' in cause &&
        cause.code === 'UNIMPLEMENTED') ||
      /(?:rns_sync_confirmed|rns_stored) (?:not found|not allowed)/i.test(error.message) ||
      /MeshRns\.(?:syncConfirmed|stored).*not (?:implemented|a function)/i.test(error.message)
    ) {
      throw new RadioError('rns_update_required')
    }
    throw error
  }
}
