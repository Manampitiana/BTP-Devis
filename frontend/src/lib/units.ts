/**
 * Unités du cahier des charges (section 6.1) et conversions.
 * Règle : aucune conversion sans facteur fiable et explicite.
 * Ex. « 1 sac = 50 kg » dépend du produit : il vient de la fiche matériau, jamais d'ici.
 */
import { err, ok, type Result } from './result'

export type Unit = 'm' | 'm2' | 'm3' | 'kg' | 't' | 'u' | 'sac' | 'L' | 'h' | 'j' | 'forfait'

export type Dimension = 'longueur' | 'surface' | 'volume' | 'masse' | 'nombre' | 'conditionnement' | 'liquide' | 'temps' | 'global'

export interface UnitInfo {
  symbol: string
  label: string
  dimension: Dimension
}

export const UNITS: Record<Unit, UnitInfo> = {
  m: { symbol: 'm', label: 'Mètre linéaire', dimension: 'longueur' },
  m2: { symbol: 'm²', label: 'Mètre carré', dimension: 'surface' },
  m3: { symbol: 'm³', label: 'Mètre cube', dimension: 'volume' },
  kg: { symbol: 'kg', label: 'Kilogramme', dimension: 'masse' },
  t: { symbol: 't', label: 'Tonne', dimension: 'masse' },
  u: { symbol: 'u', label: 'Unité / pièce', dimension: 'nombre' },
  sac: { symbol: 'sac', label: 'Sac', dimension: 'conditionnement' },
  L: { symbol: 'L', label: 'Litre', dimension: 'liquide' },
  h: { symbol: 'h', label: 'Heure', dimension: 'temps' },
  j: { symbol: 'j', label: 'Journée', dimension: 'temps' },
  forfait: { symbol: 'forfait', label: 'Forfait', dimension: 'global' },
}

export const UNIT_LIST = Object.keys(UNITS) as Unit[]

export interface UnitConversion {
  from: Unit
  to: Unit
  /** valeur en `to` = valeur en `from` × factor */
  factor: number
}

/**
 * Seules conversions universelles. h ↔ j est volontairement absent :
 * la durée d'une journée de travail dépend de l'organisation.
 */
export const BUILT_IN_CONVERSIONS: readonly UnitConversion[] = [
  { from: 't', to: 'kg', factor: 1000 },
  { from: 'kg', to: 't', factor: 0.001 },
  { from: 'm3', to: 'L', factor: 1000 },
  { from: 'L', to: 'm3', factor: 0.001 },
]

/**
 * Convertit une valeur. `extra` reçoit les conversions propres à un matériau
 * (ex. { from: 'sac', to: 'kg', factor: 50 }), validées par l'utilisateur autorisé.
 */
export function convert(value: number, from: Unit, to: Unit, extra: readonly UnitConversion[] = []): Result<number> {
  if (!Number.isFinite(value)) return err('Valeur invalide')
  if (from === to) return ok(value)
  const rule = [...extra, ...BUILT_IN_CONVERSIONS].find((c) => c.from === from && c.to === to)
  if (!rule || !(rule.factor > 0)) {
    return err(`Conversion ${UNITS[from].symbol} → ${UNITS[to].symbol} impossible sans facteur défini`)
  }
  return ok(value * rule.factor)
}

export const sameDimension = (a: Unit, b: Unit): boolean => UNITS[a].dimension === UNITS[b].dimension

// ---------------------------------------------------------------------------
// Quantités : saisie et affichage
// ---------------------------------------------------------------------------

const qtyFormat = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 3 })

/** 12.5, 'm3' → « 12,5 m³ » */
export function formatQty(value: number, unit: Unit): string {
  const n = qtyFormat.format(value).replace(/[\u202f\u00a0]/g, '\u00a0')
  return `${n}\u00a0${UNITS[unit].symbol}`
}

/** Lit « 6,40 », « 6.4 » ou « 1 250,5 ». Refuse le vide, le texte et les valeurs négatives. */
export function parseQty(input: string): Result<number> {
  const cleaned = input.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.')
  if (cleaned === '' || !/^-?\d+(\.\d+)?$/.test(cleaned)) return err('Nombre invalide')
  const n = Number(cleaned)
  if (n < 0) return err('La valeur ne peut pas être négative')
  return ok(n)
}