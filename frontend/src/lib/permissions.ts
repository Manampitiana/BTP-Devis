/**
 * Droits par profil, par action et par ressource (cahier des charges, section 3).
 * Ces règles pilotent l'interface (menus, boutons, pages). Le serveur Laravel devra
 * les appliquer à nouveau sur chaque requête : l'interface seule ne protège rien.
 */
import type { Role, User } from '../types/auth'

export type Action = 'consulter' | 'creer' | 'modifier' | 'supprimer' | 'valider' | 'exporter' | 'publier' | 'administrer'

export type Resource =
  | 'clients'
  | 'projects'
  | 'metre'
  | 'catalog'
  | 'estimates'
  | 'invoices'
  | 'payments'
  | 'expenses'
  | 'reports'
  | 'settings'
  | 'users'
  | 'audit'

export const ROLES: readonly Role[] = ['admin', 'responsable', 'metreur', 'commercial', 'comptable', 'magasinier', 'client']

export const ROLE_LABEL: Record<Role, string> = {
  admin: 'Administrateur',
  responsable: 'Responsable BTP',
  metreur: 'Métreur / Technicien',
  commercial: 'Commercial',
  comptable: 'Comptable',
  magasinier: 'Magasinier',
  client: 'Client',
}

export const RESOURCES: readonly Resource[] = [
  'clients',
  'projects',
  'metre',
  'catalog',
  'estimates',
  'invoices',
  'payments',
  'expenses',
  'reports',
  'settings',
  'users',
  'audit',
]

export const RESOURCE_LABEL: Record<Resource, string> = {
  clients: 'Clients',
  projects: 'Projets',
  metre: 'Métré',
  catalog: 'Catalogue',
  estimates: 'Devis',
  invoices: 'Factures',
  payments: 'Paiements',
  expenses: 'Dépenses',
  reports: 'Rapports',
  settings: 'Paramètres',
  users: 'Utilisateurs',
  audit: 'Journal',
}

/** Lettre affichée dans la matrice des droits. */
export const ACTION_CODE: Record<Action, string> = {
  consulter: 'L',
  creer: 'C',
  modifier: 'M',
  supprimer: 'S',
  valider: 'V',
  exporter: 'E',
  publier: 'P',
  administrer: 'A',
}

export const ACTION_LABEL: Record<Action, string> = {
  consulter: 'Lire',
  creer: 'Créer',
  modifier: 'Modifier',
  supprimer: 'Supprimer',
  valider: 'Valider',
  exporter: 'Exporter',
  publier: 'Publier',
  administrer: 'Administrer',
}

const ALL: readonly Action[] = ['consulter', 'creer', 'modifier', 'supprimer', 'valider', 'exporter', 'publier', 'administrer']

type Grant = Partial<Record<Resource, readonly Action[]>>

export const PERMISSIONS: Record<Role, Grant> = {
  admin: Object.fromEntries(RESOURCES.map((r) => [r, ALL])) as Grant,
  responsable: {
    clients: ['consulter', 'creer', 'modifier', 'exporter'],
    projects: ['consulter', 'creer', 'modifier', 'valider', 'exporter'],
    metre: ['consulter', 'creer', 'modifier', 'valider', 'exporter'],
    catalog: ['consulter', 'creer', 'modifier'],
    estimates: ['consulter', 'creer', 'modifier', 'valider', 'exporter', 'publier'],
    invoices: ['consulter', 'exporter'],
    payments: ['consulter'],
    expenses: ['consulter', 'creer', 'modifier', 'exporter'],
    reports: ['consulter', 'exporter'],
  },
  metreur: {
    clients: ['consulter'],
    projects: ['consulter', 'modifier'],
    metre: ['consulter', 'creer', 'modifier'],
    catalog: ['consulter'],
    estimates: ['consulter', 'creer', 'modifier'],
  },
  commercial: {
    clients: ['consulter', 'creer', 'modifier', 'exporter'],
    projects: ['consulter'],
    metre: ['consulter'],
    catalog: ['consulter'],
    estimates: ['consulter', 'creer', 'modifier', 'exporter', 'publier'],
    invoices: ['consulter'],
    reports: ['consulter'],
  },
  comptable: {
    clients: ['consulter'],
    projects: ['consulter'],
    catalog: ['consulter'],
    estimates: ['consulter', 'exporter'],
    invoices: ['consulter', 'creer', 'modifier', 'valider', 'exporter'],
    payments: ['consulter', 'creer', 'modifier', 'valider', 'exporter'],
    expenses: ['consulter', 'creer', 'modifier', 'exporter'],
    reports: ['consulter', 'exporter'],
  },
  magasinier: {
    catalog: ['consulter', 'modifier'],
  },
  client: {
    projects: ['consulter'],
    estimates: ['consulter', 'exporter'],
    invoices: ['consulter', 'exporter'],
    payments: ['consulter'],
  },
}

export function roleCan(role: Role, action: Action, resource: Resource): boolean {
  return PERMISSIONS[role][resource]?.includes(action) ?? false
}

/** Un compte suspendu ou absent n'a aucun droit. */
export function canUser(user: Pick<User, 'role' | 'active'> | null | undefined, action: Action, resource: Resource): boolean {
  return Boolean(user && user.active && roleCan(user.role, action, resource))
}

/** Pages d'accueil possibles, dans l'ordre : la première autorisée devient l'accueil du profil. */
const HOME_CANDIDATES: ReadonlyArray<{ to: string; resource: Resource }> = [
  { to: '/', resource: 'reports' },
  { to: '/projets', resource: 'projects' },
  { to: '/devis', resource: 'estimates' },
  { to: '/factures', resource: 'invoices' },
  { to: '/clients', resource: 'clients' },
  { to: '/catalogue', resource: 'catalog' },
]

export function homePath(role: Role): string {
  return HOME_CANDIDATES.find((c) => roleCan(role, 'consulter', c.resource))?.to ?? '/projets'
}