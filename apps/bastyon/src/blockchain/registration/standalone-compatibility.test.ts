// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest'
import { recover } from '@nextgen/pocketnet/account/keys'
import { buildProfileTx } from '@nextgen/pocketnet/registration/profile-tx'
import { Buffer } from '../utils/buffer-polyfill'
import { deriveMessengerKeys, mnemonicToSeed, seedToKeyPair } from '../core/keys/key-generator'
import { generateP2PKHAddress } from '../core/addresses/address-generator'
import { exportUserInfo, serializeUserInfo } from '@nextgen/pocketnet/registration/user-info'
import { buildTransaction } from '../core/transactions/transaction-builder'

vi.mock('@/i18n', () => ({ t: (key: string) => key }))
afterEach(() => {
  vi.useRealTimers()
})

it('Bastyon and standalone recover the same address and publish identical userInfo bytes', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(1700000000000)
  const phrase = 'abandon '.repeat(11) + 'about'
  const identity = await recover(phrase)
  const seed = Buffer.from(mnemonicToSeed(phrase, false))
  const keyPair = seedToKeyPair(seed, undefined, false)
  const { address } = generateP2PKHAddress(keyPair.publicKey)
  expect(identity.address).toBe(address)
  expect(address).toBe('PBXC5v3VYuYMCT5nQKNd1VJp2oMqccKtPy')
  const keys = deriveMessengerKeys(keyPair.privateKey).map((key) => key.public)
  expect(identity.messengerKeys()).toEqual(keys)
  const profile = { name: 'BarterTest', language: 'ru', keys }
  const input = { txid: 'aa'.repeat(32), vout: 0, amount: 0.001, scriptPubKey: identity.script }
  const standalone = buildProfileTx(identity, input, profile.name, profile.language)
  identity.destroy()
  const bastyon = await buildTransaction({
    unspents: [input],
    fromAddress: address,
    keyPair,
    serializedData: serializeUserInfo(profile),
    operationType: 'userInfo',
  })
  expect(standalone.message).toEqual(exportUserInfo(profile))
  expect(standalone.hex).toBe(bastyon.hex)
})

it('two-input Barteron transactions match btc17, including the third vote push', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(1700000000000)
  const { buildContent, signerFromPair } = await import('@nextgen/pocketnet/wallet/content')
  const { upvoteShareObject, brtAccountObject, brtOfferObject } =
    await import('@nextgen/pocketnet/actions/objects')
  const phrase = 'abandon '.repeat(11) + 'about'
  const user = await recover(phrase)
  const keyPair = seedToKeyPair(Buffer.from(mnemonicToSeed(phrase, false)), undefined, false)
  const coins = [0, 1].map((vout) => ({
    txid: 'ee'.repeat(32),
    vout,
    amount: 0.001,
    scriptPubKey: user.script,
  }))
  for (const obj of [
    upvoteShareObject({ share: 'af'.repeat(32), value: 4, vsaddress: user.address }),
    brtAccountObject({ tags: [17] }, user.address),
    brtOfferObject(
      {
        language: 'ru',
        caption: 'Тест',
        description: 'Фото',
        tag: 17,
        tags: [],
        condition: 'new',
        images: ['https://pocketnet.app:8092/i/demo.jpg'],
        geohash: 'ucfv0',
        price: 123,
      },
      user.address
    ),
  ]) {
    const built = await buildTransaction({
      unspents: coins,
      keyPair,
      fromAddress: user.address,
      serializedData: obj.serialized,
      operationType: obj.type,
      ...(obj.opReturnExtra ? { opReturnData: Buffer.from(obj.opReturnExtra) } : {}),
    })
    const standalone = buildContent(user, coins, obj)
    expect(standalone.hex).toBe(built.hex)
    expect(buildContent(signerFromPair(user.address, keyPair.ecPair), coins, obj)).toEqual(
      standalone
    )
  }
  user.destroy()
})
