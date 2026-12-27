/**
 * Montants en Ariary : entiers uniquement (aucune décimale).
 * Le backend Laravel reste l'autorité (DECIMAL) ; ce module sert à l'aperçu en direct
 * et reproduit la même règle d'arrondi : chaque montant dérivé est arrondi une seule fois.
 */
import { err, ok, type Result } from './result'

export type Ariary = number
export const CURRENCY = 'Ar'

/** Arrondi à l'entier le plus proche, symétrique pour les avoirs (montants négatifs). */
export function roundAr(n: number): Ariary {
  return Math.sign(n) * Math.round(Math.abs(n))
}

/**
 * Montant d'une ligne = quantité × prix unitaire.
 * La quantité est ramenée en millièmes (entier) pour éviter les erreurs de virgule flottante.
 */
export function lineAmount(quantity: number, unitPrice: Ariary): Ariary {
  const milli = Math.round(quantity * 1000)
  return roundAr((milli * unitPrice) / 1000)
}

/** Pourcentage d'une base, taux à 2 décimales maximum (ex. 7,5 %). */
export function percentOf(base: Ariary, ratePct: number): Ariary {
  const basisPoints = Math.round(ratePct * 100)
  return roundAr((base * basisPoints) / 10000)
}

export const sum = (values: readonly number[]): Ariary => values.reduce((a, b) => a + b, 0)

// ---------------------------------------------------------------------------
// Affichage et saisie
// ---------------------------------------------------------------------------

const nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 })

/** 12450000 → « 12 450 000 Ar » (espaces insécables : pas de retour à la ligne au milieu). */
export function formatAr(n: Ariary, opts: { withCurrency?: boolean } = {}): string {
  const { withCurrency = true } = opts
  const digits = nf.format(roundAr(n)).replace(/[\u202f\u00a0]/g, '\u00a0')
  return withCurrency ? `${digits}\u00a0${CURRENCY}` : digits
}

/** Lit une saisie utilisateur : « 12 450 000 », « 12450000 Ar », « 1250,5 ». */
export function parseAr(input: string): Result<Ariary> {
  const cleaned = input
    .replace(/ar/gi, '')
    .replace(/[\s\u00a0\u202f]/g, '')
    .replace(',', '.')
  if (cleaned === '' || !/^-?\d+(\.\d+)?$/.test(cleaned)) return err('Montant invalide')
  return ok(roundAr(Number(cleaned)))
}

// ---------------------------------------------------------------------------
// Totaux d'un devis (cahier des charges, section 7.1)
// ---------------------------------------------------------------------------

export type CostCategory = 'materiaux' | 'main_oeuvre' | 'transport' | 'materiel' | 'sous_traitance'

export interface PricedLine {
  quantity: number
  unitPrice: Ariary
  category: CostCategory
}

/** Tous les taux sont des paramètres de l'organisation : aucun taux fiscal imposé. */
export interface TotalsParams {
  /** Frais indirects, % du coût direct. */
  overheadPct: number
  /** Remise, % du sous-total avant remise. */
  discountPct: number
  /** Taxe applicable (ex. TVA), % du montant après remise. */
  taxPct: number
}

export const DEFAULT_TOTALS_PARAMS: TotalsParams = { overheadPct: 0, discountPct: 0, taxPct: 0 }

export interface Totals {
  byCategory: Record<CostCategory, Ariary>
  directCost: Ariary
  overhead: Ariary
  subtotalBeforeDiscount: Ariary
  discount: Ariary
  subtotalAfterDiscount: Ariary
  tax: Ariary
  total: Ariary
}

export function validateTotalsParams(p: TotalsParams): Result<TotalsParams> {
  for (const [name, v] of Object.entries(p)) {
    if (!Number.isFinite(v) || v < 0 || v > 100) return err(`Taux invalide : ${name} doit être entre 0 et 100`)
  }
  return ok(p)
}

export function computeTotals(lines: readonly PricedLine[], params: TotalsParams = DEFAULT_TOTALS_PARAMS): Totals {
  const byCategory: Record<CostCategory, Ariary> = {
    materiaux: 0,
    main_oeuvre: 0,
    transport: 0,
    materiel: 0,
    sous_traitance: 0,
  }
  for (const l of lines) byCategory[l.category] += lineAmount(l.quantity, l.unitPrice)

  const directCost = sum(Object.values(byCategory))
  const overhead = percentOf(directCost, params.overheadPct)
  const subtotalBeforeDiscount = directCost + overhead
  const discount = percentOf(subtotalBeforeDiscount, params.discountPct)
  const subtotalAfterDiscount = subtotalBeforeDiscount - discount
  const tax = percentOf(subtotalAfterDiscount, params.taxPct)

  return {
    byCategory,
    directCost,
    overhead,
    subtotalBeforeDiscount,
    discount,
    subtotalAfterDiscount,
    tax,
    total: subtotalAfterDiscount + tax,
  }
}

// ---------------------------------------------------------------------------
// Factures et paiements
// ---------------------------------------------------------------------------

export interface Balance {
  paid: Ariary
  balance: Ariary
  isOverpaid: boolean
}

export function invoiceBalance(total: Ariary, payments: readonly Ariary[]): Balance {
  const paid = sum(payments)
  return { paid, balance: total - paid, isOverpaid: paid > total }
}

/** Refuse un paiement nul, négatif ou qui dépasse le solde dû. */
export function canAcceptPayment(total: Ariary, alreadyPaid: Ariary, amount: Ariary): Result<Ariary> {
  if (!Number.isInteger(amount) || amount <= 0) return err('Le montant doit être un entier positif')
  if (alreadyPaid + amount > total) return err('Le paiement dépasse le solde dû')
  return ok(amount)
}