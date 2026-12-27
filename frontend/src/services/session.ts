import { canUser, type Action, type Resource } from '../lib/permissions'
import type { User } from '../types/auth'

/**
 * Utilisateur connecté, côté « serveur simulé ». Avec Laravel, ce rôle sera tenu par le jeton
 * d'authentification : chaque requête saura qui la fait, et le serveur filtrera en conséquence.
 */
let current: User | null = null

/** Garde-fou « serveur » : refuse l'action si le profil connecté n'y a pas droit. */
export function assertCan(action: Action, resource: Resource): void {
  if (!canUser(current, action, resource)) throw new Error('Accès refusé : votre profil n’a pas le droit d’effectuer cette action.')
}

export const session = {
  get: (): User | null => current,
  set: (user: User | null): void => {
    current = user
  },
}