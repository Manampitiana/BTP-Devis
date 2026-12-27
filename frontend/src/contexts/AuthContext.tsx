import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { canUser, type Action, type Resource } from '../lib/permissions'
import { setUnauthorizedHandler } from '../services/api/httpClient'
import { authService } from '../services/auth'
import type { User } from '../types/auth'

interface AuthValue {
  user: User | null
  /** Vrai tant qu'on cherche à retrouver la session après un rechargement. */
  loading: boolean
  login: (email: string, password: string) => Promise<User>
  logout: () => Promise<void>
  /** Change son mot de passe (obligatoire après la création d'un compte). Met la session à jour. */
  changePassword: (currentPassword: string, newPassword: string) => Promise<User>
  /** Droit de l'utilisateur connecté sur une ressource. Sert à l'interface seulement. */
  can: (action: Action, resource: Resource) => boolean
}

const AuthContext = createContext<AuthValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    authService.restore().then((u) => {
      if (cancelled) return
      setUser(u)
      setLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [])

  // Le serveur a refusé le jeton (session expirée, compte suspendu) : on revient à la connexion.
  useEffect(() => {
    setUnauthorizedHandler(() => setUser(null))
    return () => setUnauthorizedHandler(null)
  }, [])

  const login = useCallback(async (email: string, password: string) => {
    const u = await authService.login(email, password)
    setUser(u)
    return u
  }, [])

  const logout = useCallback(async () => {
    await authService.logout()
    setUser(null)
  }, [])

  const changePassword = useCallback(async (currentPassword: string, newPassword: string) => {
    const u = await authService.changePassword(currentPassword, newPassword)
    setUser(u)
    return u
  }, [])

  const can = useCallback((action: Action, resource: Resource) => canUser(user, action, resource), [user])

  const value = useMemo(() => ({ user, loading, login, logout, changePassword, can }), [user, loading, login, logout, changePassword, can])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth doit être utilisé dans un AuthProvider')
  return ctx
}