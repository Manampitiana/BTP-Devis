/**
 * Prix datés : prix courant, ancienneté et prix par unité d'usage.
 * Logique pure. Le seuil d'ancienneté est un paramètre, pas une norme : il viendra
 * des paramètres de l'organisation.
 */
import { roundAr, type Ariary } from './money'
import { err, ok, type Result } from './result'
import { convert, type Unit, type UnitConversion } from './units'

export const STALE_AFTER_DAYS = 90

export interface PricePoint {
  effectiveDate: string
  price: Ariary
}

export type PriceState = 'ok' | 'ancien' | 'manquant'

export const todayIso = (): string => new Date().toISOString().slice(0, 10)

export function daysBetween(fromIso: string, toIso: string): number {
  return Math.floor((Date.parse(toIso) - Date.parse(fromIso)) / 86_400_000)
}

/**
 * Prix en vigueur : le plus récent dont la date d'effet n'est pas dans le futur. À date égale, le DERNIER saisi
 * l'emporte (corriger un prix = en ajouter un nouveau) : les entrées sont rangées de la plus ancienne saisie à la
 * plus récente, comme le fait le serveur (même règle dans App\Support\Estimate\RecipePricing).
 */
export function currentPrice<T extends PricePoint>(entries: readonly T[], asOf: string = todayIso()): T | undefined {
  let best: T | undefined
  for (const e of entries) {
    if (e.effectiveDate <= asOf && (best === undefined || e.effectiveDate >= best.effectiveDate)) best = e
  }
  return best
}

export function priceState(
  entry: PricePoint | undefined,
  asOf: string = todayIso(),
  staleAfterDays: number = STALE_AFTER_DAYS,
): { state: PriceState; ageDays?: number } {
  if (!entry) return { state: 'manquant' }
  const ageDays = daysBetween(entry.effectiveDate, asOf)
  return { state: ageDays > staleAfterDays ? 'ancien' : 'ok', ageDays }
}

/**
 * Prix par unité d'usage = prix par unité d'achat ÷ facteur de conversion.
 * Ex. 32 000 Ar le sac de 50 kg → 640 Ar le kg. Échoue si la conversion n'est pas définie.
 */
export function pricePerUseUnit(
  price: Ariary,
  purchaseUnit: Unit,
  useUnit: Unit,
  conversions: readonly UnitConversion[],
): Result<Ariary> {
  const factor = convert(1, purchaseUnit, useUnit, conversions)
  if (!factor.ok) return err(factor.error)
  return ok(roundAr(price / factor.value))
}