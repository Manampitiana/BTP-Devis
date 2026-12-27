/**
 * Authentification et comptes via l'API Laravel (Sanctum). Remplace le service simulé quand VITE_API_URL est renseignée.
 * Les droits ne sont PAS décidés ici : le serveur répond 403 à chaque action interdite, quel que soit l'état de l'interface.
 */
import type { AuthService, CreatedUser, User, UserInput } from '../../types/auth'
import { session } from '../session'
import { api, ApiError, tokenStore } from './httpClient'

/** Forme envoyée par le serveur : les champs absents arrivent à « null ». */
type ApiUser = Omit<User, 'clientId' | 'lastLoginAt'> & { clientId: string | null; lastLoginAt: string | null }

const toUser = ({ clientId, lastLoginAt, ...rest }: ApiUser): User => ({
  ...rest,
  clientId: clientId ?? undefined,
  lastLoginAt: lastLoginAt ?? undefined,
})

export const apiAuthService: AuthService = {
  async login(email, password) {
    const res = await api.post<{ data: { token: string; user: ApiUser } }>('/auth/login', { email: email.trim(), password }, { auth: false })
    const user = toUser(res.data.user)
    tokenStore.set(res.data.token)
    session.set(user)
    return user
  },

  async logout() {
    try {
      await api.post('/auth/logout')
    } catch {
      /* le jeton est de toute façon oublié ici ; le serveur le laissera expirer */
    }
    tokenStore.clear()
    session.set(null)
  },

  /** Retrouve la session après un rechargement : le jeton est vérifié auprès du serveur. */
  async restore() {
    if (!tokenStore.get()) {
      session.set(null)
      return null
    }
    try {
      const res = await api.get<{ data: ApiUser }>('/auth/me')
      const user = toUser(res.data)
      session.set(user)
      return user
    } catch (e) {
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) tokenStore.clear()
      session.set(null)
      return null
    }
  },

  async listUsers() {
    const res = await api.get<{ data: ApiUser[] }>('/users')
    return res.data.map(toUser)
  },

  /** Le mot de passe provisoire n'est renvoyé qu'ici, une seule fois : l'interface doit l'afficher aussitôt. */
  async createUser(input: UserInput): Promise<CreatedUser> {
    const res = await api.post<{ data: ApiUser; temporaryPassword: string }>('/users', toBody(input))
    return { ...toUser(res.data), temporaryPassword: res.temporaryPassword }
  },

  async updateUser(id, input) {
    const res = await api.put<{ data: ApiUser }>(`/users/${encodeURIComponent(id)}`, toBody(input))
    return toUser(res.data)
  },

  async setActive(id, active) {
    await api.patch(`/users/${encodeURIComponent(id)}/active`, { active })
  },

  async changePassword(currentPassword, newPassword) {
    const res = await api.post<{ data: ApiUser }>('/auth/password', { currentPassword, newPassword })
    const user = toUser(res.data)
    session.set(user)
    return user
  },
}

const toBody = (input: UserInput) => ({
  name: input.name.trim(),
  email: input.email.trim(),
  role: input.role,
  clientId: input.role === 'client' ? (input.clientId ?? null) : null,
})