/**
 * Comparaison des prix entre fournisseurs. Logique pure.
 * Pour chaque fournisseur, le prix pris en compte est son prix le plus récent à la date choisie.
 * Les prix d'un même matériau sont tous exprimés dans son unité d'achat : ils sont donc comparables.
 */
import type { MaterialRow, PriceEntry } from '../types/catalog'
import type { Supplier } from '../types/supplier'
import { currentPrice, priceState, todayIso, type PriceState } from './pricing'
import { percent } from './tracking'

export interface ComparisonCell {
  supplierId: string
  entry?: PriceEntry
  state?: PriceState
  ageDays?: number
  /** Écart en % par rapport au meilleur prix ; absent pour le meilleur. */
  gapPct?: number
  isBest: boolean
}

export interface ComparisonRow {
  row: MaterialRow
  cells: ComparisonCell[]
  best?: PriceEntry
  /** Nombre de fournisseurs qui ont un prix : sans au moins deux, il n'y a rien à comparer. */
  pricedCount: number
}

/** Prix en vigueur de chaque fournisseur à la date donnée. */
export function pricesBySupplier(prices: readonly PriceEntry[], asOf: string = todayIso()): Map<string, PriceEntry> {
  const ids = new Set(prices.flatMap((p) => (p.supplierId ? [p.supplierId] : [])))
  const result = new Map<string, PriceEntry>()
  for (const id of ids) {
    const entry = currentPrice(
      prices.filter((p) => p.supplierId === id),
      asOf,
    )
    if (entry) result.set(id, entry)
  }
  return result
}

/** Une ligne par matériau qui a au moins un prix chez l'un des fournisseurs donnés. */
export function compareMaterials(rows: readonly MaterialRow[], suppliers: readonly Supplier[], asOf: string = todayIso()): ComparisonRow[] {
  const result: ComparisonRow[] = []
  for (const row of rows) {
    const current = pricesBySupplier(row.prices, asOf)
    const priced = suppliers.filter((s) => current.has(s.id))
    if (priced.length === 0) continue

    const lowest = Math.min(...priced.map((s) => (current.get(s.id) as PriceEntry).price))
    const best = priced.map((s) => current.get(s.id) as PriceEntry).find((e) => e.price === lowest)

    const cells: ComparisonCell[] = suppliers.map((s) => {
      const entry = current.get(s.id)
      if (!entry) return { supplierId: s.id, isBest: false }
      const state = priceState(entry, asOf)
      const isBest = entry.price === lowest
      return {
        supplierId: s.id,
        entry,
        state: state.state,
        ageDays: state.ageDays,
        isBest,
        gapPct: isBest ? undefined : percent(entry.price - lowest, lowest),
      }
    })
    result.push({ row, cells, best, pricedCount: priced.length })
  }
  return result.sort((a, b) => a.row.material.name.localeCompare(b.row.material.name, 'fr'))
}