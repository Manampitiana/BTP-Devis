import type { Ariary, CostCategory, Totals, TotalsParams } from '../lib/money'
import type { Unit } from '../lib/units'

/** Annexe B du cahier des charges. */
export type EstimateStatus = 'brouillon' | 'en_validation' | 'envoye' | 'accepte' | 'refuse' | 'expire' | 'annule'

export interface EstimateLine {
  id: string
  code?: string
  designation: string
  unit: Unit
  quantity: number
  /** Prix unitaire figé : une modification du catalogue ne change jamais une ligne existante. */
  unitPrice: Ariary
  category: CostCategory
  source: 'manual' | 'metre' | 'labor'
  /** Ligne de métré d'origine, pour ne pas importer deux fois la même quantité. */
  metreLineId?: string
  workItemId?: string
  /** Raison pour laquelle la ligne doit être vérifiée. Bloque l'envoi tant qu'elle n'est pas levée. */
  flag?: string
}

/** Un lot du devis. */
export interface EstimateSection {
  id: string
  name: string
  lines: EstimateLine[]
}

export interface EstimateVersion {
  id: string
  number: number
  status: EstimateStatus
  sections: EstimateSection[]
  params: TotalsParams
  /** Totaux recalculés par le serveur (absents du service simulé) : l'interface les recalcule aussi, ils doivent être identiques. */
  totals?: Totals
  /** AAAA-MM-JJ */
  validUntil?: string
  paymentTerms?: string
  exclusions?: string
  createdAt: string
  createdBy: string
  issuedAt?: string
  issuedBy?: string
  respondedAt?: string
}

export interface Estimate {
  id: string
  projectId: string
  /** Numéro unique, généré par le système (D-2026-001). */
  number: string
  title: string
  /** Versions par ordre croissant : la dernière est la version courante. */
  versions: EstimateVersion[]
  isDemo: boolean
  createdAt: string
}

export type EstimateVersionPatch = Pick<EstimateVersion, 'sections' | 'params' | 'validUntil' | 'paymentTerms' | 'exclusions'>


export interface EstimateCreateInput {
  projectId: string
  title: string
  sections?: EstimateSection[]
  /** Demande au SERVEUR de préremplir le devis depuis le métré du projet (prix courants, pertes, conversions). */
  importMetre?: boolean
}

/** Résultat d'un import du métré fait par le serveur. */
export interface ServerMetreImport {
  estimate: Estimate
  imported: number
  alreadyImported: number
  skipped: Array<{ label: string; reason: string }>
}

/** Contrat commun au service simulé et au service qui parle à l'API Laravel. */
export interface EstimatesService {
  list(): Promise<Estimate[]>
  get(id: string): Promise<Estimate | null>
  create(input: EstimateCreateInput): Promise<Estimate>
  /** Enregistre le contenu d'un brouillon, d'un bloc. Refusé pour toute version figée. */
  saveVersion(estimateId: string, versionId: string, patch: EstimateVersionPatch): Promise<Estimate>
  setStatus(estimateId: string, versionId: string, status: EstimateStatus): Promise<Estimate>
  createVersion(estimateId: string): Promise<Estimate>
  /** Présent seulement avec le serveur : il importe et valorise les lignes de métré lui-même. */
  importMetre?(estimateId: string, versionId: string): Promise<ServerMetreImport>
}