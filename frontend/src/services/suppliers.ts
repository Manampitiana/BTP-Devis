/**
 * Service Fournisseurs : simulé en mémoire, ou branché sur l'API Laravel (/api/v1/suppliers) quand
 * VITE_API_URL est renseignée. Même contrat dans les deux cas. Les fournisseurs de démonstration sont FICTIFS
 * et partagent leurs identifiants avec le seeder Laravel (DemoCatalogSeeder).
 */
import { apiSuppliersService } from './api/apiSuppliers'
import { isApiMode } from './api/httpClient'
import type { Supplier, SupplierInput, SuppliersService } from '../types/supplier'

const delay = (ms = 250) => new Promise<void>((resolve) => window.setTimeout(resolve, ms))
const today = () => new Date().toISOString().slice(0, 10)
const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Rapproche le nom d'un fournisseur de démonstration de son identifiant (prix du catalogue). */
export const DEMO_SUPPLIER_IDS: Record<string, string> = {
  'Quincaillerie démo A': 'd3a50000-0000-4000-8000-000000000001',
  'Quincaillerie démo B': 'd3a50000-0000-4000-8000-000000000002',
  'Carrière démo': 'd3a50000-0000-4000-8000-000000000003',
  'Briqueterie démo': 'd3a50000-0000-4000-8000-000000000004',
  'Revêtements démo': 'd3a50000-0000-4000-8000-000000000005',
}

const demo = (n: number, s: Omit<Supplier, 'id' | 'active' | 'isDemo' | 'createdAt'>): Supplier => ({
  id: `d3a50000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  active: true,
  isDemo: true,
  createdAt: '2026-06-01',
  ...s,
})

let suppliers: Supplier[] = [
  demo(1, {
    name: 'Quincaillerie démo A',
    contactName: 'Rivo Andry',
    phone: '+261 20 00 100 01',
    email: 'a@exemple.mg',
    address: 'Lot 10, Analakely, Antananarivo',
    region: 'Antananarivo',
    deliveryTerms: 'Livraison à Antananarivo sous 2 jours ouvrés. Minimum de commande à convenir.',
    products: 'Ciment, fer à béton, quincaillerie, carrelage.',
  }),
  demo(2, {
    name: 'Quincaillerie démo B',
    contactName: 'Mamy Rakoto',
    phone: '+261 20 00 100 02',
    region: 'Antananarivo',
    deliveryTerms: 'Retrait au dépôt, ou livraison payante selon la distance.',
    products: 'Ciment, sable, fer à béton, tôles.',
  }),
  demo(3, {
    name: 'Carrière démo',
    contactName: 'Hasina Ravelo',
    phone: '+261 20 00 100 03',
    region: 'Antsirabe',
    deliveryTerms: 'Enlèvement sur site, ou livraison en camion avec supplément de transport.',
    products: 'Sable de rivière, gravillon.',
  }),
  demo(4, {
    name: 'Briqueterie démo',
    phone: '+261 20 00 100 04',
    region: 'Antsirabe',
    deliveryTerms: 'Livraison par palette, délai de 5 jours.',
    products: 'Briques cuites.',
  }),
  demo(5, {
    name: 'Revêtements démo',
    contactName: 'Soa Randria',
    phone: '+261 20 00 100 05',
    email: 'revetements@exemple.mg',
    region: 'Antananarivo',
    deliveryTerms: 'Livraison sur chantier sous 3 jours. Casse non reprise.',
    products: 'Carrelage, faïence, colle et joints.',
  }),
]

function assertUniqueName(name: string, exceptId?: string) {
  const clash = suppliers.some((s) => s.id !== exceptId && normalize(s.name) === normalize(name))
  if (clash) throw new Error('Un fournisseur porte déjà ce nom.')
}

const mockSuppliersService: SuppliersService = {
  async list(query: { includeInactive?: boolean } = {}): Promise<Supplier[]> {
    await delay()
    return suppliers.filter((s) => query.includeInactive || s.active).sort((a, b) => a.name.localeCompare(b.name, 'fr'))
  },

  async get(id: string): Promise<Supplier | null> {
    await delay(150)
    return suppliers.find((s) => s.id === id) ?? null
  },

  async create(input: SupplierInput): Promise<Supplier> {
    await delay()
    assertUniqueName(input.name)
    const created: Supplier = { ...input, id: crypto.randomUUID(), active: true, isDemo: false, createdAt: today() }
    suppliers = [...suppliers, created]
    return created
  },

  async update(id: string, input: SupplierInput): Promise<Supplier> {
    await delay()
    const current = suppliers.find((s) => s.id === id)
    if (!current) throw new Error('Fournisseur introuvable')
    assertUniqueName(input.name, id)
    const updated = { ...current, ...input }
    suppliers = suppliers.map((s) => (s.id === id ? updated : s))
    return updated
  },

  async setActive(id: string, active: boolean): Promise<void> {
    await delay()
    suppliers = suppliers.map((s) => (s.id === id ? { ...s, active } : s))
  },
}

/** Serveur Laravel si VITE_API_URL est renseignée, sinon service simulé en mémoire. */
export const suppliersService: SuppliersService = isApiMode ? apiSuppliersService : mockSuppliersService