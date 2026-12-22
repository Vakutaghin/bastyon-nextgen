import { extensions } from './extensions'
// Copied as is from the old app: barteron.gui src/data/delivery_data.json.
// Pickup points (category 97): only these addresses may publish them, and only
// their points are offered when a seller picks delivery. On in both networks.

export const PICKUP_POINT_OWNERS: readonly string[] = [
  'PCJ2gYX2exnZtCnhE6maHTLQAfkJBFTgt9',
  'PHdW4pwWbFdoofVhSEfPSHgradmrvZdbE5',
  'PBjV827sqgz7dJybRb9MKbQKgzFGFzXWZc',
  'PBJoaPASrV3FTMqx4uXnYhBRb8KxXMyABp',
  'PUiSd363TKeeyH7c9bqMbQ77GJHPj2XcuR',
  'PHoESoQYyUsmGLLgihBAyUaQeigMAT5ttx',
  'PTHztc3NdJadFStNL3QZCX4JAF7f97LKHi',
  'PF8UvEzMo7dEDraFVsJpvToruBV5D8u3X3',
  'PKh461d8jEaBYnKqKmeeh62ujCFMcct8h9',
  'PErTt9VweRwQWfjc2sqq1eNixbfFzc85zD',
  'PAmi64NCMHpuGYG7uRFFfaiUoRvwUxVgLx',
  'P8uLC23qDY5yxWQqYdNMd9SsXiCcj3kHAG',
  'PN95438ibecuDNMorKpfXGhbSr624gdzEr',
  'PDXHY9SvCoH2VQmukfWRqg9U5XyCsa11EB',
  'PGbX3mH5keS2dJHvwXbwdMDkKJ43JKcxpp',
  'PGYjGMZwokz1KSVqagxePxfHXXGwRLYTQs',
  'PUhLoNhgyse2CxT8gHiWusx2F7DNwrDS62',
  'PCNhr33kZKAEfnmtkjqBnuNkvhH177xEaJ',
  'PBAE9DVjMmDtyCyXpSACGQ9CG7j8nN3cLb',
  'PJyG6tYJsHo3TPUk1nWFcjUEpJRJEUyHfH',
  'PBwwtA5kxALbLg4ym2URh7MPDFxpdoRdRD',
  'PPNo2xAggvntsFJhC71eFSvxb3dSG3YpXu',
  'PG2kkVsUKCX9wJCosPqEfn5RP5jB6msUMy',
  'PSnfiAXqwqzMo5FmYP63Ggjq7DHdXyXqYN',
  'PVzwAMuhg9rf3ZLSLsBNGkcv1PF1wTPqBZ',
  'PXDzQVfpUyTmYik1aUBdgJyapj2K57LrPF',
  'PPojNNMP67ibkFhtUTuf11LXdvaN36LssC',
  'PTBRtEUyMcVWS9WsNz78NHPGqJJQkbh5Zt',
  'PJR7zbz8krhkxHNbKUYrZganT34oSKHDsZ',
  'PC6M2vGfGHpXrcdRLjdQSnmkBZNrEU942d',
  'PMDZuPoYJwkq44qxSYqhjmpRKHSEpH4E6Q',
  'PK1d16ReQfVeSJBpMtkqYDRxQ2BChsHz1N',
  'PXj4hQASzVZ9UgTbfM1zh17UQZZC8rGutm',
  'PKzBRk2CMNsUpuAsf6LM6LgwBvpoeqmHzK',
  'PNAdziGs9P7uBxFANcEMvcQHGiuvnWWB11',
  'PPGNWqWeXMwHon8snDoLNbbT2nkZrN967c',
  'PLs3uQQ6Qe92zcDtz6TuFBhijWiWrNShxM',
  'PSLnMseJAnqCaQwzzcZcgHqc9sAu8EnAYr',
  'PRuoSexkT3uAuCPJ4jqE7v7zAqRKMASkMN',
  'PJqeAWrLVvirmszGTqXiBr1K9aV2KasQoV',
  'PHQLw52etgJWySpTiYhwAMYUVyMv8LSGhp',
  'TCBZP1MiPCCyevfa31wKp3xQedwVa7Tdn4',
  'TWEE5wJDL2EjR6iryH5mTyebDZWRbPZ733',
  'TVSeQiPd94EHuE5KVX986V4d1qw4ZdU4L1',
]

/** May publish a pickup point, and their points are offered to sellers. */
export function isPickupPointOwner(address: string | null | undefined): boolean {
  if (!address) return false
  if (PICKUP_POINT_OWNERS.includes(address)) return true
  return extensions.roles?.pickup(address) ?? false
}
