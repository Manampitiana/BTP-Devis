/** Profils du cahier des charges, section 3. */
export type Role = 'admin' | 'responsable' | 'metreur' | 'commercial' | 'comptable' | 'magasinier' | 'client'

export interface User {
  id: string
  name: string
  email: string
  role: Role
  active: boolean
  /** Seulement pour le profil « client » : le client dont il voit les documents. */
  clientId?: string
  isDemo: boolean
  /** Vrai pour un compte créé avec un mot de passe provisoire : il doit le changer avant tout. */
  mustChangePassword?: boolean
  createdAt: string
  lastLoginAt?: string
}

export interface UserInput {
  name: string
  email: string
  role: Role
  clientId?: string
}

/** Réponse à la création d'un compte : le mot de passe provisoire n'existe qu'ici, une seule fois. */
export type CreatedUser = User & { temporaryPassword?: string }

/** Contrat commun au service simulé et au service qui parle à l'API Laravel. */
export interface AuthService {
  login(email: string, password: string): Promise<User>
  logout(): Promise<void>
  /** Retrouve la session après un rechargement de la page. */
  restore(): Promise<User | null>
  listUsers(): Promise<User[]>
  createUser(input: UserInput): Promise<CreatedUser>
  updateUser(id: string, input: UserInput): Promise<User>
  setActive(id: string, active: boolean): Promise<void>
  changePassword(currentPassword: string, newPassword: string): Promise<User>
}

/** Contrat du journal d'audit. `record` ne sert qu'aux services encore simulés. */
export interface AuditService {
  record(action: string, label: string, target?: string, who?: { id?: string; name: string }): void
  list(): Promise<AuditEvent[]>
}

/** Une entrée du journal d'audit : qui a fait quoi, et quand. */
export interface AuditEvent {
  id: string
  /** Date et heure ISO. */
  at: string
  userId?: string
  userName: string
  /** Code stable de l'action, ex. « facture.emise ». */
  action: string
  label: string
  target?: string
}