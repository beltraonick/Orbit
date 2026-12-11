// Accounts remembered on this device (like Instagram's account list), so
// someone who signs out by mistake can get back in with one tap. Stored in
// this browser only; each entry can be removed from the login screen.

export interface SavedAccount {
  email: string
  name: string
  role: string
  token: string
  savedAt: number
}

const KEY = 'orbit_saved_accounts'

export function getSavedAccounts(): SavedAccount[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]') as SavedAccount[]
    return Array.isArray(list) ? list.filter(a => a && a.email && a.token) : []
  } catch {
    return []
  }
}

export function saveAccount(a: Omit<SavedAccount, 'savedAt'>) {
  try {
    const list = getSavedAccounts().filter(x => x.email.toLowerCase() !== a.email.toLowerCase())
    list.unshift({ ...a, savedAt: Date.now() })
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, 5)))
  } catch { /* ignore */ }
}

export function removeSavedAccount(email: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify(getSavedAccounts().filter(x => x.email.toLowerCase() !== email.toLowerCase())))
  } catch { /* ignore */ }
}
