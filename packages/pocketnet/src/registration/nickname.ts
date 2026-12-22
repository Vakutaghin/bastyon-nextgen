export const NICKNAME_MAX_LENGTH = 20

export function containsReservedName(name: string) {
  return /bastyon|pocketnet/.test(name.toLowerCase().replace(/[^a-z]/g, ''))
}

export function nicknameError(name: string) {
  if (!name.trim()) return 'empty'
  if (!/^[a-zA-Z0-9_]+$/.test(name)) return 'characters'
  if (name.length > NICKNAME_MAX_LENGTH) return 'length'
  if (containsReservedName(name)) return 'reserved'
  return null
}

export function hasOtherOwner(users: { address: string }[], address?: string | null) {
  const owner = users[0]?.address
  return !!owner && owner !== address
}
