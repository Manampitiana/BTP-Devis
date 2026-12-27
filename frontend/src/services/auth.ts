/**
 * Authentification et utilisateurs simulés. Mêmes garde-fous que ceux du futur serveur :
 * limitation des tentatives, comptes suspendus refusés, impossibilité de se retirer ses propres droits.
 * Les mots de passe ci-dessous sont des mots de passe de DÉMONSTRATION : Laravel (Sanctum) les remplacera.
 */
import { canUser } from '../lib/permissions'
import type { AuthService, Role, User, UserInput } from '../types/auth'
import { apiAuthService } from './api/apiAuth'
import { isApiMode } from './api/httpClient'
import { auditService } from './audit'
import { session } from './session'

const delay = (ms = 250) => new Promise<void>((resolve) => window.setTimeout(resolve, ms))
const today = () => new Date().toISOString().slice(0, 10)
const normalize = (s: string) => s.trim().toLowerCase()
const STORAGE_KEY = 'btp.session'

export const DEMO_PASSWORD = 'demo1234'
const MAX_ATTEMPTS = 5
const LOCK_MS = 30_000

const demo = (id: string, name: string, email: string, role: Role, extra: Partial<User> = {}): User => ({
  id,
  name,
  email,
  role,
  active: true,
  isDemo: true,
  createdAt: '2026-06-01',
  ...extra,
})

let users: User[] = [
  demo('u-admin', 'Hery Andrianina', 'admin@exemple.mg', 'admin'),
  demo('u-resp', 'Njaka Rabe', 'responsable@exemple.mg', 'responsable'),
  demo('u-metr', 'Tiana Raharison', 'metreur@exemple.mg', 'metreur'),
  demo('u-comm', 'Mialy Razafy', 'commercial@exemple.mg', 'commercial'),
  demo('u-comp', 'Fanja Ramanana', 'comptable@exemple.mg', 'comptable'),
  demo('u-magas', 'Lova Rakoto', 'magasinier@exemple.mg', 'magasinier'),
  demo('u-client', 'Mme Rasoamanana', 'client@exemple.mg', 'client', { clientId: 'd3a10000-0000-4000-8000-000000000003' }),
]

/** Comptes de démonstration proposés sur la page de connexion. */
export const demoAccounts = (): Array<Pick<User, 'name' | 'email' | 'role'>> =>
  users.filter((u) => u.isDemo).map(({ name, email, role }) => ({ name, email, role }))

const attempts = new Map<string, { count: number; lockedUntil: number }>()

function requireAdmin() {
  if (!canUser(session.get(), 'administrer', 'users')) throw new Error('Accès refusé : réservé aux administrateurs.')
}

const activeAdmins = (list: readonly User[]) => list.filter((u) => u.role === 'admin' && u.active).length

const mockAuthService: AuthService = {
  async login(email: string, password: string): Promise<User> {
    await delay()
    const key = normalize(email)
    const state = attempts.get(key) ?? { count: 0, lockedUntil: 0 }
    if (state.lockedUntil > Date.now()) {
      throw new Error(`Trop de tentatives. Réessayez dans ${Math.ceil((state.lockedUntil - Date.now()) / 1000)} secondes.`)
    }

    const user = users.find((u) => normalize(u.email) === key)
    const passwordOk = Boolean(user) && password === DEMO_PASSWORD

    if (!user || !passwordOk) {
      const count = state.count + 1
      const locking = count >= MAX_ATTEMPTS
      attempts.set(key, locking ? { count: 0, lockedUntil: Date.now() + LOCK_MS } : { count, lockedUntil: 0 })
      auditService.record('auth.echec', `Échec de connexion pour ${email.trim() || 'adresse vide'}`, undefined, { name: 'Anonyme' })
      if (locking) throw new Error(`Trop de tentatives. Réessayez dans ${LOCK_MS / 1000} secondes.`)
      // Même message pour un compte inconnu et un mauvais mot de passe : on ne révèle pas quels comptes existent.
      throw new Error('Adresse e-mail ou mot de passe incorrect.')
    }
    if (!user.active) throw new Error('Ce compte est suspendu. Contactez un administrateur.')

    attempts.delete(key)
    const logged: User = { ...user, lastLoginAt: new Date().toISOString() }
    users = users.map((u) => (u.id === user.id ? logged : u))
    session.set(logged)
    try {
      window.sessionStorage.setItem(STORAGE_KEY, logged.id)
    } catch {
      /* stockage indisponible : la session ne survivra pas à un rechargement */
    }
    auditService.record('auth.connexion', `Connexion de ${logged.name}`)
    return logged
  },

  async logout(): Promise<void> {
    const user = session.get()
    if (user) auditService.record('auth.deconnexion', `Déconnexion de ${user.name}`)
    session.set(null)
    try {
      window.sessionStorage.removeItem(STORAGE_KEY)
    } catch {
      /* ignoré */
    }
  },

  /** Retrouve la session après un rechargement de la page. */
  async restore(): Promise<User | null> {
    let id: string | null = null
    try {
      id = window.sessionStorage.getItem(STORAGE_KEY)
    } catch {
      id = null
    }
    const user = id ? users.find((u) => u.id === id && u.active) : undefined
    session.set(user ?? null)
    return user ?? null
  },

  async listUsers(): Promise<User[]> {
    await delay()
    requireAdmin()
    return [...users].sort((a, b) => a.name.localeCompare(b.name, 'fr'))
  },

  /** Invitation simulée : le compte est créé avec le mot de passe de démonstration. */
  async createUser(input: UserInput): Promise<User> {
    await delay()
    requireAdmin()
    if (users.some((u) => normalize(u.email) === normalize(input.email))) throw new Error('Un compte utilise déjà cette adresse e-mail.')
    if (input.role === 'client' && !input.clientId) throw new Error('Un compte client doit être rattaché à un client.')
    const created: User = {
      id: crypto.randomUUID(),
      name: input.name.trim(),
      email: input.email.trim(),
      role: input.role,
      clientId: input.role === 'client' ? input.clientId : undefined,
      active: true,
      isDemo: false,
      createdAt: today(),
    }
    users = [...users, created]
    auditService.record('utilisateur.cree', `Compte créé pour ${created.name}`, created.email)
    return created
  },

  async updateUser(id: string, input: UserInput): Promise<User> {
    await delay()
    requireAdmin()
    const current = users.find((u) => u.id === id)
    if (!current) throw new Error('Utilisateur introuvable')
    if (users.some((u) => u.id !== id && normalize(u.email) === normalize(input.email))) throw new Error('Un compte utilise déjà cette adresse e-mail.')
    if (input.role === 'client' && !input.clientId) throw new Error('Un compte client doit être rattaché à un client.')
    if (session.get()?.id === id && input.role !== current.role) throw new Error('Vous ne pouvez pas modifier votre propre profil.')
    if (current.role === 'admin' && input.role !== 'admin' && current.active && activeAdmins(users) <= 1) {
      throw new Error('Il doit rester au moins un administrateur actif.')
    }
    const updated: User = { ...current, ...input, clientId: input.role === 'client' ? input.clientId : undefined }
    users = users.map((u) => (u.id === id ? updated : u))
    if (current.role !== updated.role) auditService.record('utilisateur.role', `Profil de ${updated.name} changé : ${current.role} vers ${updated.role}`, updated.email)
    else auditService.record('utilisateur.modifie', `Compte de ${updated.name} modifié`, updated.email)
    return updated
  },

  async setActive(id: string, active: boolean): Promise<void> {
    await delay()
    requireAdmin()
    const current = users.find((u) => u.id === id)
    if (!current) throw new Error('Utilisateur introuvable')
    if (!active && session.get()?.id === id) throw new Error('Vous ne pouvez pas suspendre votre propre compte.')
    if (!active && current.role === 'admin' && current.active && activeAdmins(users) <= 1) {
      throw new Error('Il doit rester au moins un administrateur actif.')
    }
    users = users.map((u) => (u.id === id ? { ...u, active } : u))
    auditService.record(active ? 'utilisateur.reactive' : 'utilisateur.suspendu', `Compte de ${current.name} ${active ? 'réactivé' : 'suspendu'}`, current.email)
  },
  /** Le mot de passe simulé est commun et fixe : il ne se change qu'avec le vrai serveur. */
  async changePassword(): Promise<User> {
    throw new Error('Le changement de mot de passe n’est disponible qu’avec le serveur (VITE_API_URL).')
  },
}

/** Serveur Laravel si VITE_API_URL est renseignée, sinon service simulé en mémoire. */
export const authService: AuthService = isApiMode ? apiAuthService : mockAuthService