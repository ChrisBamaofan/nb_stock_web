export type AuthRole = 'ADMIN' | 'TRADER'

export interface AuthProfile {
  username: string
  role: AuthRole | string
  token?: string
}

const TOKEN_KEY = 'nb_stock_token'
const USER_KEY = 'nb_stock_user'

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY)
}

export function getUser(): AuthProfile | null {
  const raw = localStorage.getItem(USER_KEY)
  if (!raw) return null
  try {
    return JSON.parse(raw) as AuthProfile
  } catch {
    return null
  }
}

export function isLoggedIn(): boolean {
  return !!getToken()
}

export function isAdmin(): boolean {
  const u = getUser()
  return !!u && String(u.role).toUpperCase() === 'ADMIN'
}

export function saveAuth(profile: AuthProfile, token: string) {
  localStorage.setItem(TOKEN_KEY, token)
  localStorage.setItem(USER_KEY, JSON.stringify({ username: profile.username, role: profile.role }))
}

export function clearAuth() {
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(USER_KEY)
}
