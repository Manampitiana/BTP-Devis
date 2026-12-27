/**
 * Suivi réel : budget du devis accepté comparé aux dépenses engagées et dépensées.
 * Logique pure. Le budget de référence est le coût direct du devis accepté.
 */
import type { Estimate, EstimateVersion } from '../types/estimate'
import type { Expense } from '../types/expense'
import { acceptedVersion } from './invoices'
import { sectionTotal, versionTotals } from './estimates'
import { sum, type Ariary, type CostCategory } from './money'

/** Seuil d'alerte « proche du plafond », en % du budget. Paramètre, pas une norme. */
export const ALERT_THRESHOLD_PCT = 90

export type TrackingState = 'ok' | 'proche' | 'depasse' | 'hors_budget'

export interface TrackingRow {
  key: string
  budget: Ariary
  engaged: Ariary
  spent: Ariary
  /** Budget − engagé − dépensé : négatif en cas de dépassement. */
  remaining: Ariary
  /** (engagé + dépensé) en % du budget, une décimale. Absent si le budget est nul. */
  usedPct?: number
  state: TrackingState
}

/** Pourcentage à une décimale ; absent si le total est nul. */
export const percent = (part: number, whole: number): number | undefined =>
  whole > 0 ? Math.round((part * 1000) / whole) / 10 : undefined

const CATEGORIES: readonly CostCategory[] = ['materiaux', 'main_oeuvre', 'transport', 'materiel', 'sous_traitance']
export const NO_LOT = 'Hors lot'

function stateOf(budget: Ariary, committed: Ariary): TrackingState {
  if (budget === 0 && committed > 0) return 'hors_budget'
  if (committed > budget) return 'depasse'
  if (budget > 0 && committed * 100 >= budget * ALERT_THRESHOLD_PCT) return 'proche'
  return 'ok'
}

function makeRow(key: string, budget: Ariary, expenses: readonly Expense[]): TrackingRow {
  const engaged = sum(expenses.filter((e) => e.state === 'engage').map((e) => e.amount))
  const spent = sum(expenses.filter((e) => e.state === 'depense').map((e) => e.amount))
  const committed = engaged + spent
  return { key, budget, engaged, spent, remaining: budget - committed, usedPct: percent(committed, budget), state: stateOf(budget, committed) }
}

/** Devis de référence d'un projet : le plus récent qui a une version acceptée. */
export function budgetSource(estimates: readonly Estimate[], projectId: string): { estimate: Estimate; version: EstimateVersion } | undefined {
  const candidates = estimates
    .filter((e) => e.projectId === projectId)
    .flatMap((estimate) => {
      const version = acceptedVersion(estimate)
      return version ? [{ estimate, version }] : []
    })
    .sort((a, b) => b.estimate.number.localeCompare(a.estimate.number))
  return candidates[0]
}

/** Écart global d'un projet : coût direct du devis de référence contre l'engagé et le dépensé. */
export function projectVariance(version: EstimateVersion, expenses: readonly Expense[]): TrackingRow {
  return makeRow('projet', versionTotals(version).directCost, expenses)
}

/** Une ligne par catégorie qui a un budget ou des dépenses. */
export function compareByCategory(version: EstimateVersion | undefined, expenses: readonly Expense[]): TrackingRow[] {
  const budget = version ? versionTotals(version).byCategory : undefined
  return CATEGORIES.map((c) => makeRow(c, budget?.[c] ?? 0, expenses.filter((e) => e.category === c))).filter(
    (r) => r.budget > 0 || r.engaged > 0 || r.spent > 0,
  )
}

/** Une ligne par lot du devis, plus « Hors lot » pour les dépenses sans lot connu. */
export function compareByLot(version: EstimateVersion | undefined, expenses: readonly Expense[]): TrackingRow[] {
  const sections = version?.sections ?? []
  const names = new Set(sections.map((s) => s.name))
  const rows = sections.map((s) => makeRow(s.name, sectionTotal(s), expenses.filter((e) => e.lot === s.name)))
  const orphans = expenses.filter((e) => !e.lot || !names.has(e.lot))
  if (orphans.length > 0) rows.push(makeRow(NO_LOT, 0, orphans))
  return rows
}

export interface Margins {
  /** Revenu prévu : sous-total après remise, taxes exclues (une taxe n'est pas une marge). */
  revenue: Ariary
  /** Budget : coût direct du devis. */
  budgetCost: Ariary
  plannedMargin: Ariary
  plannedMarginPct?: number
  engaged: Ariary
  spent: Ariary
  /** Revenu prévu moins ce qui est dépensé à ce jour. */
  actualMargin: Ariary
  actualMarginPct?: number
  /** Revenu prévu moins dépensé et engagé. */
  forecastMargin: Ariary
}

export function computeMargins(version: EstimateVersion | undefined, expenses: readonly Expense[]): Margins {
  const totals = version ? versionTotals(version) : undefined
  const revenue = totals?.subtotalAfterDiscount ?? 0
  const budgetCost = totals?.directCost ?? 0
  const engaged = sum(expenses.filter((e) => e.state === 'engage').map((e) => e.amount))
  const spent = sum(expenses.filter((e) => e.state === 'depense').map((e) => e.amount))
  return {
    revenue,
    budgetCost,
    plannedMargin: revenue - budgetCost,
    plannedMarginPct: percent(revenue - budgetCost, revenue),
    engaged,
    spent,
    actualMargin: revenue - spent,
    actualMarginPct: percent(revenue - spent, revenue),
    forecastMargin: revenue - spent - engaged,
  }
}