import type { Ariary } from '../lib/money'
import type { Unit } from '../lib/units'

/**
 * Tarif de main-d'œuvre. Le coût interne et le prix de vente sont séparés
 * (cahier des charges, 5.8) : le devis utilise le prix de vente.
 */
export interface LaborRate {
  id: string
  /** Métier ou prestation. */
  name: string
  unit: Unit
  cost: Ariary
  price: Ariary
  active: boolean
  isDemo: boolean
  updatedAt: string
}

export type LaborRateInput = Pick<LaborRate, 'name' | 'unit' | 'cost' | 'price'>

/** Contrat commun au service simulé et au service qui parle à l'API Laravel. */
export interface LaborService {
  list(query?: { includeInactive?: boolean }): Promise<LaborRate[]>
  create(input: LaborRateInput): Promise<LaborRate>
  update(id: string, input: LaborRateInput): Promise<LaborRate>
  setActive(id: string, active: boolean): Promise<void>
}