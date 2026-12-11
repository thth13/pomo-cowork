// The public guest profile ID alone cannot reopen a claimed guest's Premium reports.
function guestKey(id: string, create: boolean) {
  const storageKey = 'pomo:premium-device:' + id
  let key = localStorage.getItem(storageKey)
  if (!key && create) {
    key = Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('')
    localStorage.setItem(storageKey, key)
  }
  return key
}

export function premiumHeaders(identity: string, claim = false): Record<string, string> {
  if (!identity.startsWith('anon_')) return { Authorization: 'Bearer ' + identity }
  const key = guestKey(identity, claim)
  return { 'x-anonymous-id': identity, ...(key ? { 'x-guest-access': key } : {}) }
}
