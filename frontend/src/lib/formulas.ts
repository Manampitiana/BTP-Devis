/**
 * Formules de métré (cahier des charges, 6.2 et annexe A).
 * Chaque calcul renvoie la formule, les paramètres et le résultat : traçabilité (CA-06).
 * Ces résultats sont des estimations de métré, jamais un dimensionnement structurel.
 */
import { err, ok, type Result } from './result'
import type { Unit } from './units'

/** Annexe B : état d'une mesure. Les ouvrages sensibles restent « à vérifier ». */
export type MeasureStatus = 'calculee' | 'a_verifier'

export interface MetreResult {
  value: number
  unit: Unit
  /** Formule lisible, ex. « L × l ». */
  formula: string
  /** Paramètres ayant produit le résultat, pour l'audit et l'affichage. */
  params: Record<string, number>
  status: MeasureStatus
  /** true si saisi à la main plutôt que calculé. */
  manual: boolean
}

export interface CalcOptions {
  /** Ouvrage structurel ou sensible : validation humaine obligatoire. */
  sensitive?: boolean
}

const MAX_DIMENSION_M = 1000 // garde-fou contre les fautes de frappe (1 km)

/** Arrondi des quantités à 3 décimales. */
export const roundQty = (n: number): number => Math.round(n * 1000) / 1000

/** Pour les conditionnements entiers (sacs, pièces) : on achète toujours l'entier supérieur. */
export const ceilQty = (n: number): number => Math.ceil(roundQty(n))

function checkDim(label: string, v: number, allowZero = false): string | null {
  if (!Number.isFinite(v)) return `${label} : valeur invalide`
  if (v < 0 || (!allowZero && v === 0)) return `${label} doit être ${allowZero ? 'positif ou nul' : 'supérieur à 0'}`
  if (v > MAX_DIMENSION_M) return `${label} semble irréaliste (> ${MAX_DIMENSION_M} m), vérifiez l'unité`
  return null
}

function build(
  value: number,
  unit: Unit,
  formula: string,
  params: Record<string, number>,
  opts: CalcOptions,
): MetreResult {
  return {
    value: roundQty(value),
    unit,
    formula,
    params,
    status: opts.sensitive ? 'a_verifier' : 'calculee',
    manual: false,
  }
}

/** Surface rectangulaire = longueur × largeur */
export function rectArea(length: number, width: number, opts: CalcOptions = {}): Result<MetreResult> {
  const e = checkDim('Longueur', length) ?? checkDim('Largeur', width)
  if (e) return err(e)
  return ok(build(length * width, 'm2', 'L × l', { L: length, l: width }, opts))
}

/** Volume parallélépipédique = longueur × largeur × hauteur (ou épaisseur) */
export function boxVolume(length: number, width: number, height: number, opts: CalcOptions = {}): Result<MetreResult> {
  const e = checkDim('Longueur', length) ?? checkDim('Largeur', width) ?? checkDim('Hauteur / épaisseur', height)
  if (e) return err(e)
  return ok(build(length * width * height, 'm3', 'L × l × h', { L: length, l: width, h: height }, opts))
}

/** Périmètre d'un rectangle = 2 × (longueur + largeur) */
export function rectPerimeter(length: number, width: number, opts: CalcOptions = {}): Result<MetreResult> {
  const e = checkDim('Longueur', length) ?? checkDim('Largeur', width)
  if (e) return err(e)
  return ok(build(2 * (length + width), 'm', '2 × (L + l)', { L: length, l: width }, opts))
}

/**
 * Surface nette d'un mur = longueur × hauteur − somme des ouvertures.
 * Les règles de tableaux et d'embrasures varient : elles ne sont pas appliquées ici.
 */
export function wallNetArea(
  length: number,
  height: number,
  openings: readonly number[] = [],
  opts: CalcOptions = {},
): Result<MetreResult> {
  const e = checkDim('Longueur', length) ?? checkDim('Hauteur', height)
  if (e) return err(e)
  if (openings.some((o) => !Number.isFinite(o) || o < 0)) return err('Une ouverture a une surface invalide')
  const gross = length * height
  const opened = openings.reduce((a, b) => a + b, 0)
  if (opened > gross) return err('Les ouvertures dépassent la surface du mur')
  return ok(build(gross - opened, 'm2', '(L × H) − ouvertures', { L: length, H: height, ouvertures: opened }, opts))
}

/** Quantité avec perte = quantité théorique × (1 + taux de perte / 100). Le taux est un paramètre documenté. */
export function withLoss(quantity: number, lossPct: number): Result<number> {
  if (!Number.isFinite(quantity) || quantity < 0) return err('Quantité invalide')
  if (!Number.isFinite(lossPct) || lossPct < 0 || lossPct > 100) return err('Taux de perte invalide (0 à 100)')
  return ok(roundQty(quantity * (1 + lossPct / 100)))
}

/** Marque une mesure saisie à la main : conservée telle quelle, signalée comme manuelle. */
export function manualMeasure(value: number, unit: Unit, opts: CalcOptions = {}): Result<MetreResult> {
  if (!Number.isFinite(value) || value < 0) return err('Quantité invalide')
  return ok({ value: roundQty(value), unit, formula: 'Saisie manuelle', params: {}, status: opts.sensitive ? 'a_verifier' : 'calculee', manual: true })
}