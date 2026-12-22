import { secp256k1 } from '@noble/curves/secp256k1'
import { base58check } from '../account/address'
import { ACCOUNT_PREFIX } from '../account/paths'
import { hash256, hash160, toBase58Check } from '../account/address'
import { bytesToHex, concatBytes, hexToBytes, utf8ToBytes } from '@noble/hashes/utils'
import type { Identity } from '../account/keys'
import {
  COINBASE_MATURITY,
  POCKETNET_TX_MATURITY,
  DEFAULT_TX_FEE,
  DUST_VALUE,
  toSatoshis,
  type UTXO,
} from './amounts'

export type Unspent = UTXO & { scriptPubKey: string }

const satoshis = (u: Unspent) => toSatoshis(u.amount)
const fee = toSatoshis(DEFAULT_TX_FEE)
export function usable(u: Unspent, script: string) {
  return (
    u &&
    !u.blocked &&
    !u.spent &&
    u.scriptPubKey === script &&
    /^[0-9a-f]{64}$/i.test(u.txid) &&
    Number.isInteger(u.vout) &&
    u.vout >= 0 &&
    u.vout <= 0xffffffff &&
    Number.isFinite(u.amount) &&
    Number.isSafeInteger(satoshis(u)) &&
    satoshis(u) > 0 &&
    (u.amountSat === undefined || u.amountSat === satoshis(u)) &&
    (!u.coinbase || (u.confirmations ?? 0) >= COINBASE_MATURITY) &&
    (!u.pockettx || (u.confirmations ?? 0) >= POCKETNET_TX_MATURITY)
  )
}

function uint32(n: number) {
  const bytes = new Uint8Array(4)
  new DataView(bytes.buffer).setUint32(0, n, true)
  return bytes
}

// Fixed scripts here all fit in one CompactSize byte. Each pushed field is <= 75 bytes.
function field(data: Uint8Array) {
  if (data.length >= 253) throw new Error('invalidLength')
  return concatBytes(Uint8Array.of(data.length), data)
}

export type ContentSigner = Pick<Identity, 'publicKey' | 'script' | 'signDigest'>
interface Content {
  type: string
  serialized: string
  opReturnExtra?: string
}

// Standard Pocketnet v2 P2PKH social transaction. Its only spendable output
// goes back to the signer. No arbitrary recipients or script input from the UI.
export function buildContent(identity: ContentSigner, coins: UTXO[], obj: Content) {
  const total = coins.reduce((sum, u) => sum + toSatoshis(u.amount), 0)
  if (
    !coins.length ||
    coins.length > 100 ||
    !Number.isSafeInteger(total) ||
    total - fee < toSatoshis(DUST_VALUE) ||
    new Set(coins.map((c) => c.txid.toLowerCase() + ':' + c.vout)).size !== coins.length ||
    !coins.every((c) => usable(c as Unspent, identity.script))
  )
    throw new Error('badFunding')
  const hash = hash256(utf8ToBytes(obj.serialized))
  const extra = utf8ToBytes(obj.opReturnExtra ?? '')
  if (extra.length > 75) throw new Error('invalidLength')
  const data = concatBytes(
    Uint8Array.of(0x6a),
    field(utf8ToBytes(obj.type)),
    field(hash),
    extra.length ? field(extra) : new Uint8Array()
  )
  return signOutputs(identity, coins, [
    output(0, data),
    output(total - fee, hexToBytes(identity.script)),
  ])
}

function output(value: number, script: Uint8Array) {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error('badFunding')
  const amount = new Uint8Array(8)
  new DataView(amount.buffer).setBigUint64(0, BigInt(value), true)
  return concatBytes(amount, field(script))
}

export function recipientScript(address: string) {
  const decoded = base58check.decode(address)
  if (decoded.length !== 21 || decoded[0] !== ACCOUNT_PREFIX) throw new Error('invalidAddress')
  return concatBytes(Uint8Array.of(0x76, 0xa9, 20), decoded.slice(1), Uint8Array.of(0x88, 0xac))
}

export function buildDealPayment(
  identity: ContentSigner,
  coins: UTXO[],
  message: string,
  to: string,
  received: number,
  change: number
) {
  if (!/^Safe deal [a-f0-9]{26}$/.test(message)) throw new Error('invalidPayment')
  const data = concatBytes(Uint8Array.of(0x6a), field(utf8ToBytes(message)))
  const outputs = [output(0, data), output(received, recipientScript(to))]
  if (change) outputs.push(output(change, hexToBytes(identity.script)))
  return signOutputs(identity, coins, outputs)
}

function signOutputs(identity: ContentSigner, coins: UTXO[], outputs: Uint8Array[]) {
  const script = hexToBytes(identity.script)
  const time = uint32(Math.floor(Date.now() / 1000))
  const serialize = (input: (index: number) => Uint8Array) =>
    concatBytes(
      uint32(2),
      time,
      Uint8Array.of(coins.length),
      ...coins.map((c, i) =>
        concatBytes(
          hexToBytes(c.txid).reverse(),
          uint32(c.vout),
          field(input(i)),
          uint32(0xffffffff)
        )
      ),
      Uint8Array.of(outputs.length),
      ...outputs,
      uint32(0)
    )
  const signed = coins.map((_, i) => {
    const digest = hash256(
      concatBytes(
        serialize((j) => (i === j ? script : new Uint8Array())),
        uint32(1)
      )
    )
    const signature = concatBytes(identity.signDigest(digest), Uint8Array.of(1))
    return concatBytes(field(signature), field(identity.publicKey))
  })
  const tx = serialize((i) => signed[i]!)
  return { hex: bytesToHex(tx), txid: bytesToHex(hash256(tx).reverse()) }
}

// Bastyon owns the ECPair. Adapt its compact signature without exporting a key.
export function signerFromPair(
  address: string,
  pair: { publicKey: Uint8Array; sign(digest: Uint8Array): Uint8Array }
): ContentSigner {
  const publicKey = Uint8Array.from(pair.publicKey)
  const hash = hash160(publicKey)
  if (toBase58Check(hash, ACCOUNT_PREFIX) !== address) throw new Error('required_authorization')
  return {
    publicKey,
    script: '76a914' + bytesToHex(hash) + '88ac',
    signDigest: (digest) =>
      secp256k1.Signature.fromCompact(Uint8Array.from(pair.sign(digest))).toDERRawBytes(),
  }
}
