/**
 * Service Catalogue (matériaux et prix) : simulé en mémoire, ou branché sur l'API Laravel (/api/v1/materials)
 * quand VITE_API_URL est renseignée. Même contrat dans les deux cas. Les prix de démonstration sont INVENTÉS :
 * ils ne constituent ni un barème ni une référence. Les identifiants de démonstration sont ceux du seeder
 * Laravel (DemoCatalogSeeder).
 */
import { apiMaterialsService } from './api/apiCatalog'
import { isApiMode } from './api/httpClient'
import { DEMO_SUPPLIER_IDS } from './suppliers'
import type { Material, MaterialInput, MaterialQuery, MaterialRow, MaterialsService, MaterialStatus, PriceEntry, PriceInput } from '../types/catalog'

const delay = (ms = 250) => new Promise<void>((resolve) => window.setTimeout(resolve, ms))
const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const today = () => new Date().toISOString().slice(0, 10)
const CURRENT_USER = 'Utilisateur démo'

const mat = (
  n: number,
  name: string,
  category: string,
  purchaseUnit: Material['purchaseUnit'],
  useUnit: Material['useUnit'],
  extra: Partial<Material> = {},
): Material => ({
  id: `d3a60000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  reference: `MAT-${String(n).padStart(3, '0')}`,
  name,
  category,
  purchaseUnit,
  useUnit,
  conversions: [],
  status: 'actif',
  isDemo: true,
  createdAt: '2026-09-01',
  ...extra,
})

const price = (
  materialId: string,
  n: number,
  amount: number,
  effectiveDate: string,
  supplier: string,
  source: PriceEntry['source'],
): PriceEntry => ({
  id: `demo-p-${materialId}-${n}`,
  materialId,
  price: amount,
  effectiveDate,
  supplier,
  supplierId: DEMO_SUPPLIER_IDS[supplier],
  region: 'Antananarivo',
  source,
  recordedBy: 'Njaka Rabe',
  recordedAt: effectiveDate,
})

let materials: Material[] = [
  mat(1, 'Ciment CPJ 42,5', 'Liants', 'sac', 'kg', {
    specification: 'Sac de 50 kg',
    brand: 'Marque démo',
    conversions: [{ from: 'sac', to: 'kg', factor: 50 }],
  }),
  mat(2, 'Sable de rivière', 'Granulats', 'm3', 'm3'),
  mat(3, 'Gravillon 15/25', 'Granulats', 'm3', 'm3'),
  mat(4, 'Brique cuite pleine', 'Maçonnerie', 'u', 'u'),
  mat(5, 'Fer à béton Ø10', 'Ferraillage', 'u', 'm', {
    specification: 'Barre de 12 m',
    conversions: [{ from: 'u', to: 'm', factor: 12 }],
  }),
  mat(6, 'Tôle ondulée galvanisée', 'Couverture', 'u', 'u'),
  mat(7, 'Carrelage 60 × 60', 'Revêtements', 'm2', 'm2', { specification: 'Grès cérame, 1er choix' }),
  mat(8, 'Peinture acrylique', 'Peinture', 'u', 'L', {
    specification: 'Seau de 20 L',
    conversions: [{ from: 'u', to: 'L', factor: 20 }],
  }),
]

let prices: PriceEntry[] = [
  price('d3a60000-0000-4000-8000-000000000001', 1, 30000, '2026-07-10', 'Quincaillerie démo A', 'devis_fournisseur'),
  price('d3a60000-0000-4000-8000-000000000001', 2, 31000, '2026-09-12', 'Quincaillerie démo A', 'facture'),
  price('d3a60000-0000-4000-8000-000000000001', 3, 32000, '2026-11-02', 'Quincaillerie démo A', 'facture'),
  price('d3a60000-0000-4000-8000-000000000002', 1, 45000, '2026-10-20', 'Carrière démo', 'marche'),
  price('d3a60000-0000-4000-8000-000000000003', 1, 90000, '2026-06-15', 'Carrière démo', 'devis_fournisseur'), // ancien
  price('d3a60000-0000-4000-8000-000000000004', 1, 350, '2026-10-30', 'Briqueterie démo', 'facture'),
  price('d3a60000-0000-4000-8000-000000000005', 1, 18500, '2026-09-25', 'Quincaillerie démo B', 'devis_fournisseur'),
  price('d3a60000-0000-4000-8000-000000000006', 1, 38000, '2026-05-10', 'Quincaillerie démo B', 'devis_fournisseur'), // ancien
  price('d3a60000-0000-4000-8000-000000000007', 1, 45000, '2026-11-05', 'Revêtements démo', 'devis_fournisseur'),
  // Prix concurrents (antérieurs aux prix ci-dessus, pour ne pas changer le « prix actuel »)
  price('d3a60000-0000-4000-8000-000000000001', 9, 31500, '2026-10-30', 'Quincaillerie démo B', 'devis_fournisseur'),
  price('d3a60000-0000-4000-8000-000000000002', 9, 47000, '2026-10-15', 'Quincaillerie démo B', 'devis_fournisseur'),
  price('d3a60000-0000-4000-8000-000000000005', 9, 18900, '2026-09-20', 'Quincaillerie démo A', 'devis_fournisseur'),
  price('d3a60000-0000-4000-8000-000000000007', 9, 43500, '2026-11-01', 'Quincaillerie démo A', 'devis_fournisseur'),
  // matériau 8 (peinture) : volontairement sans prix, pour l'alerte « prix manquant »
]

const row = (m: Material): MaterialRow => ({ material: m, prices: prices.filter((p) => p.materialId === m.id) })

const mockMaterialsService: MaterialsService = {
  async list(query: MaterialQuery = {}): Promise<MaterialRow[]> {
    await delay()
    const needle = query.search ? normalize(query.search.trim()) : ''
    return materials
      .filter((m) => query.includeInactive || m.status === 'actif')
      .filter((m) => !query.category || m.category === query.category)
      .filter((m) => !needle || [m.name, m.reference, m.brand, m.specification].some((v) => v && normalize(v).includes(needle)))
      .sort((a, b) => a.name.localeCompare(b.name, 'fr'))
      .map(row)
  },

  async get(id: string): Promise<MaterialRow | null> {
    await delay(150)
    const m = materials.find((x) => x.id === id)
    return m ? row(m) : null
  },

  async create(input: MaterialInput): Promise<Material> {
    await delay()
    const material: Material = {
      ...input,
      id: crypto.randomUUID(),
      reference: `MAT-${String(materials.length + 1).padStart(3, '0')}`,
      status: 'actif',
      isDemo: false,
      createdAt: today(),
    }
    materials = [...materials, material]
    return material
  },

  async update(id: string, input: MaterialInput): Promise<Material> {
    await delay()
    const current = materials.find((m) => m.id === id)
    if (!current) throw new Error('Matériau introuvable')
    const updated = { ...current, ...input }
    materials = materials.map((m) => (m.id === id ? updated : m))
    return updated
  },

  async setStatus(id: string, status: MaterialStatus): Promise<Material> {
    await delay()
    const current = materials.find((m) => m.id === id)
    if (!current) throw new Error('Matériau introuvable')
    const updated = { ...current, status }
    materials = materials.map((m) => (m.id === id ? updated : m))
    return updated
  },

  /** Ajoute un prix : l'historique est conservé, rien n'est écrasé. */
  async addPrice(materialId: string, input: PriceInput): Promise<PriceEntry> {
    await delay()
    if (!materials.some((m) => m.id === materialId)) throw new Error('Matériau introuvable')
    const entry: PriceEntry = { ...input, id: crypto.randomUUID(), materialId, recordedBy: CURRENT_USER, recordedAt: today() }
    prices = [...prices, entry]
    return entry
  },
}

/** Serveur Laravel si VITE_API_URL est renseignée, sinon service simulé en mémoire. */
export const materialsService: MaterialsService = isApiMode ? apiMaterialsService : mockMaterialsService