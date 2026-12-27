import {
  BarChart3,
  Building2,
  FileText,
  LayoutDashboard,
  Package,
  Receipt,
  Settings,
  Users,
  type LucideIcon,
} from 'lucide-react'
import type { Resource } from '../../lib/permissions'

export interface NavItem {
  to: string
  label: string
  /** Libellé court pour la barre mobile. */
  shortLabel?: string
  icon: LucideIcon
  end?: boolean
  /** Le module n'apparaît que si le profil peut consulter cette ressource. */
  resource: Resource
}

/** Source unique des modules : sidebar, barre mobile et tiroir « Plus » en dérivent. */
export const NAV_ITEMS: readonly NavItem[] = [
  { to: '/', label: 'Tableau de bord', shortLabel: 'Accueil', icon: LayoutDashboard, end: true, resource: 'reports' },
  { to: '/projets', label: 'Projets', icon: Building2, resource: 'projects' },
  { to: '/devis', label: 'Devis', icon: FileText, resource: 'estimates' },
  { to: '/factures', label: 'Factures', icon: Receipt, resource: 'invoices' },
  { to: '/clients', label: 'Clients', icon: Users, resource: 'clients' },
  { to: '/catalogue', label: 'Catalogue', icon: Package, resource: 'catalog' },
  { to: '/rapports', label: 'Rapports', icon: BarChart3, resource: 'reports' },
  { to: '/parametres', label: 'Paramètres', icon: Settings, resource: 'settings' },
]

/** Les 4 modules d'usage quotidien sur chantier ; les autres vont dans « Plus ». */
export const MOBILE_PRIMARY: readonly string[] = ['/', '/projets', '/devis', '/factures']

/**
 * Un lien est actif s'il correspond exactement à la page, ou (sauf pour l'accueil) à une de ses sous-pages.
 * Même règle que celle de NavLink : la bulle de la barre mobile et le libellé en gras restent d'accord.
 */
export function isNavActive(to: string, end: boolean | undefined, pathname: string): boolean {
  if (end || to === '/') return pathname === to || pathname === `${to}/`
  return pathname === to || pathname.startsWith(`${to}/`)
}