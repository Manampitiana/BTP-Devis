/**
 * Moteur de métré : choix de la méthode, calcul tracé, et quantitatif de matériaux.
 * Logique pure. Les résultats sont des estimations de métré, jamais un dimensionnement.
 */
import type { MaterialRow } from '../types/catalog'
import type { MetreInputs, MetreMethod } from '../types/metre'
import type { MeasurementStatus, Room } from '../types/structure'
import type { WorkItem } from '../types/works'
import { boxVolume, ceilQty, manualMeasure, rectArea, roundQty, withLoss, type MetreResult } from './formulas'
import { roundAr, sum, type Ariary } from './money'
import { currentPrice, priceState, todayIso, type PriceState } from './pricing'
import { err, ok, type Result } from './result'
import { computeRoom } from './rooms'
import { convert, type Unit } from './units'

type Field = 'length' | 'width' | 'height' | 'value'

export interface MethodSpec {
  label: string
  /** Unité du résultat. null : celle de l'ouvrage (saisie manuelle). */
  unit: Unit | null
  needsRoom: boolean
  fields: readonly Field[]
}

export const METRE_METHODS: Record<MetreMethod, MethodSpec> = {
  room_floor_area: { label: 'Surface au sol d’une pièce', unit: 'm2', needsRoom: true, fields: [] },
  room_wall_area: { label: 'Surface nette des murs d’une pièce', unit: 'm2', needsRoom: true, fields: [] },
  room_volume: { label: 'Volume d’une pièce', unit: 'm3', needsRoom: true, fields: [] },
  room_perimeter: { label: 'Périmètre d’une pièce', unit: 'm', needsRoom: true, fields: [] },
  rect_area: { label: 'Surface rectangulaire (L × l)', unit: 'm2', needsRoom: false, fields: ['length', 'width'] },
  box_volume: { label: 'Volume (L × l × h)', unit: 'm3', needsRoom: false, fields: ['length', 'width', 'height'] },
  manual: { label: 'Saisie manuelle', unit: null, needsRoom: false, fields: ['value'] },
}

/** Méthodes dont le résultat a l'unité de l'ouvrage, la saisie manuelle étant toujours possible. */
export const methodsForUnit = (unit: Unit): MetreMethod[] =>
  (Object.keys(METRE_METHODS) as MetreMethod[]).filter((m) => m === 'manual' || METRE_METHODS[m].unit === unit)

export interface MetreComputation {
  result: MetreResult
  /** Pourquoi la quantité reste « à vérifier » : affiché tel quel à l'utilisateur. */
  reasons: string[]
}

export function computeMetre(
  method: MetreMethod,
  inputs: MetreInputs,
  opts: { unit: Unit; room?: Room; structural: boolean },
): Result<MetreComputation> {
  const spec = METRE_METHODS[method]
  const reasons: string[] = []
  if (opts.structural) reasons.push('Ouvrage structurel : validation humaine obligatoire')

  let raw: Result<MetreResult>
  if (spec.needsRoom) {
    if (!opts.room) return err('Choisissez une pièce')
    const calc = computeRoom(opts.room)
    raw =
      method === 'room_floor_area' ? calc.floorArea
      : method === 'room_wall_area' ? calc.wallArea
      : method === 'room_volume' ? calc.volume
      : calc.perimeter
    if (opts.room.status !== 'validee') reasons.push(`Dimensions de « ${opts.room.name} » non validées`)
  } else if (method === 'rect_area') {
    raw = rectArea(inputs.length ?? 0, inputs.width ?? 0)
  } else if (method === 'box_volume') {
    raw = boxVolume(inputs.length ?? 0, inputs.width ?? 0, inputs.height ?? 0)
  } else {
    raw = manualMeasure(inputs.value ?? 0, opts.unit)
  }

  if (!raw.ok) return raw
  if (raw.value.unit !== opts.unit) return err('L’unité du calcul ne correspond pas à celle de l’ouvrage')
  return ok({ result: { ...raw.value, status: reasons.length ? 'a_verifier' : 'calculee' }, reasons })
}

/** Statut d'une ligne à sa création : une saisie manuelle reste en brouillon tant qu'elle n'est pas contrôlée. */
export function initialStatus(result: MetreResult): MeasurementStatus {
  if (result.status === 'a_verifier') return 'a_verifier'
  return result.manual ? 'brouillon' : 'calculee'
}

export const needsValidation = (status: MeasurementStatus): boolean => status === 'brouillon' || status === 'a_verifier'

// ---------------------------------------------------------------------------
// Quantitatif des matériaux
// ---------------------------------------------------------------------------

export interface TakeoffRow {
  material: MaterialRow['material']
  /** Quantité nécessaire, en unité d'usage, pertes comprises. */
  quantityUse: number
  /** Quantité à acheter, en unité d'achat (entier supérieur pour les sacs et les pièces). */
  quantityPurchase: number
  cost?: Ariary
  priceState: PriceState
  ageDays?: number
  issue?: string
}

export interface Takeoff {
  rows: TakeoffRow[]
  total: Ariary
  complete: boolean
}

const WHOLE_UNITS: readonly Unit[] = ['sac', 'u']

/**
 * Quantité de chaque matériau = somme, sur les lignes de métré, de
 * (quantité mesurée × quantité de la recette avec perte).
 */
export function aggregateMaterials(
  lines: ReadonlyArray<{ workItemId: string; value: number }>,
  items: ReadonlyMap<string, WorkItem>,
  materials: ReadonlyMap<string, MaterialRow>,
  asOf: string = todayIso(),
): Takeoff {
  const needed = new Map<string, number>()
  for (const line of lines) {
    const item = items.get(line.workItemId)
    if (!item) continue
    for (const c of item.components) {
      const q = withLoss(c.quantityPerUnit, c.lossPct)
      if (!q.ok) continue
      needed.set(c.materialId, (needed.get(c.materialId) ?? 0) + line.value * q.value)
    }
  }

  const rows: TakeoffRow[] = []
  for (const [materialId, qty] of needed) {
    const row = materials.get(materialId)
    if (!row) continue
    const { material, prices } = row
    const quantityUse = roundQty(qty)
    const factor = convert(1, material.purchaseUnit, material.useUnit, material.conversions)
    if (!factor.ok) {
      rows.push({ material, quantityUse, quantityPurchase: quantityUse, priceState: 'manquant', issue: factor.error })
      continue
    }
    const purchaseExact = qty / factor.value
    const current = currentPrice(prices, asOf)
    const state = priceState(current, asOf)
    rows.push({
      material,
      quantityUse,
      quantityPurchase: WHOLE_UNITS.includes(material.purchaseUnit) ? ceilQty(purchaseExact) : roundQty(purchaseExact),
      cost: current ? roundAr((qty * current.price) / factor.value) : undefined,
      priceState: state.state,
      ageDays: state.ageDays,
      issue: current ? undefined : 'Prix manquant',
    })
  }

  rows.sort((a, b) => a.material.name.localeCompare(b.material.name, 'fr'))
  return { rows, total: sum(rows.map((r) => r.cost ?? 0)), complete: rows.every((r) => r.cost !== undefined) }
}