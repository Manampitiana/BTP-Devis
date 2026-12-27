/**
 * Coût des matériaux d'un ouvrage à partir de sa recette et des prix en vigueur.
 * Logique pure. Aucun dosage n'est fourni ici : les quantités viennent de la recette saisie.
 */
import type { MaterialRow } from '../types/catalog'
import type { RecipeComponent } from '../types/works'
import { withLoss } from './formulas'
import { roundAr, sum, type Ariary } from './money'
import { currentPrice, priceState, todayIso, type PriceState } from './pricing'
import { convert } from './units'

export interface RecipeLine {
  component: RecipeComponent
  material?: MaterialRow['material']
  /** Quantité par unité d'ouvrage, perte incluse (unité d'usage). */
  quantityWithLoss?: number
  /** Prix par unité d'usage, arrondi : affichage seulement. */
  unitPrice?: Ariary
  amount?: Ariary
  priceState: PriceState
  ageDays?: number
  issue?: string
}

export interface RecipeCost {
  lines: RecipeLine[]
  /** Somme des lignes calculables. */
  total: Ariary
  /** Faux si au moins une ligne n'a pas pu être chiffrée (prix ou matériau manquant). */
  complete: boolean
}

export function computeRecipeCost(
  components: readonly RecipeComponent[],
  materials: ReadonlyMap<string, MaterialRow>,
  asOf: string = todayIso(),
): RecipeCost {
  const lines: RecipeLine[] = components.map((component) => {
    const row = materials.get(component.materialId)
    if (!row) return { component, priceState: 'manquant', issue: 'Matériau introuvable' }

    const { material, prices } = row
    const qty = withLoss(component.quantityPerUnit, component.lossPct)
    if (!qty.ok) return { component, material, priceState: 'manquant', issue: qty.error }

    const current = currentPrice(prices, asOf)
    const state = priceState(current, asOf)
    if (!current) {
      return { component, material, quantityWithLoss: qty.value, priceState: 'manquant', issue: 'Prix manquant' }
    }

    const factor = convert(1, material.purchaseUnit, material.useUnit, material.conversions)
    if (!factor.ok) {
      return { component, material, quantityWithLoss: qty.value, ...state, priceState: state.state, issue: factor.error }
    }

    return {
      component,
      material,
      quantityWithLoss: qty.value,
      unitPrice: roundAr(current.price / factor.value),
      // Montant calculé depuis le prix d'achat : un seul arrondi, pas deux.
      amount: roundAr((qty.value * current.price) / factor.value),
      priceState: state.state,
      ageDays: state.ageDays,
    }
  })

  return {
    lines,
    total: sum(lines.map((l) => l.amount ?? 0)),
    complete: lines.every((l) => l.amount !== undefined),
  }
}