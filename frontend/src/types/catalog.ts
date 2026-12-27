import type { Unit, UnitConversion } from '../lib/units'

/** Annexe B : matériau actif, inactif ou archivé. */
export type MaterialStatus = 'actif' | 'inactif' | 'archive'

export type PriceSource = 'devis_fournisseur' | 'facture' | 'marche' | 'estimation'

export interface Material {
  id: string
  /** Référence générée par le système (MAT-001). */
  reference: string
  name: string
  category: string
  specification?: string
  brand?: string
  /** Unité dans laquelle le matériau est acheté et tarifé. */
  purchaseUnit: Unit
  /** Unité dans laquelle il est consommé dans les ouvrages. */
  useUnit: Unit
  /** Conversions propres au produit (ex. 1 sac = 50 kg), jamais déduites. */
  conversions: UnitConversion[]
  status: MaterialStatus
  isDemo: boolean
  createdAt: string
}

export type MaterialInput = Omit<Material, 'id' | 'reference' | 'status' | 'isDemo' | 'createdAt'>

/** Un prix daté, par unité d'achat. Les anciens prix restent dans l'historique. */
export interface PriceEntry {
  id: string
  materialId: string
  /** Ariary, par unité d'achat. */
  price: number
  /** Date d'effet, AAAA-MM-JJ. */
  effectiveDate: string
  /** Nom du fournisseur au moment de la saisie, conservé même si la fiche change. */
  supplier?: string
  supplierId?: string
  region: string
  source: PriceSource
  sourceNote?: string
  recordedBy: string
  recordedAt: string
}

export type PriceInput = Omit<PriceEntry, 'id' | 'materialId' | 'recordedBy' | 'recordedAt'>

export interface MaterialRow {
  material: Material
  prices: PriceEntry[]
}

export interface MaterialQuery {
  search?: string
  category?: string
  includeInactive?: boolean
}

/** Contrat commun au service simulé et au service qui parle à l'API Laravel. */
export interface MaterialsService {
  list(query?: MaterialQuery): Promise<MaterialRow[]>
  get(id: string): Promise<MaterialRow | null>
  create(input: MaterialInput): Promise<Material>
  /** L'unité d'achat ne change plus dès qu'un prix existe (le serveur refuse). */
  update(id: string, input: MaterialInput): Promise<Material>
  setStatus(id: string, status: MaterialStatus): Promise<Material>
  /** Ajoute un prix : l'historique est conservé, rien n'est écrasé. */
  addPrice(materialId: string, input: PriceInput): Promise<PriceEntry>
}