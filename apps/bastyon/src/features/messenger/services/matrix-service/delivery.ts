// Matrix exposes unsigned.transaction_id only to the originating device.
// Never publish an SDK txnId containing a timestamp or device information.
export const DELIVERY_ID = 'app.bastyon.delivery_id'
export function deliveryMarker(txnId?: string) {
  return txnId && /^bst\.[a-f0-9-]{36}$/.test(txnId) ? { [DELIVERY_ID]: txnId } : undefined
}
