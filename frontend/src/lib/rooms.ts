/**
 * Calculs d'une pièce à partir de ses dimensions. Logique pure, réutilise lib/formulas.
 * Chaque résultat garde sa formule et ses paramètres (traçabilité, CA-06).
 */
import { boxVolume, rectArea, rectPerimeter, roundQty, wallNetArea, type MetreResult } from './formulas'
import { ok, type Result } from './result'

export interface OpeningDims {
  width: number
  height: number
  quantity: number
}

export interface RoomDims {
  length: number
  width: number
  height: number
  openings: readonly OpeningDims[]
}

export interface RoomCalc {
  floorArea: Result<MetreResult>
  perimeter: Result<MetreResult>
  /** Surface nette des murs = périmètre × hauteur − ouvertures. */
  wallArea: Result<MetreResult>
  volume: Result<MetreResult>
  openingsArea: number
}

export const openingsArea = (openings: readonly OpeningDims[]): number =>
  roundQty(openings.reduce((sum, o) => sum + o.width * o.height * o.quantity, 0))

export function computeRoom(d: RoomDims): RoomCalc {
  const opened = openingsArea(d.openings)
  const perimeter = rectPerimeter(d.length, d.width)

  const wallRaw = perimeter.ok ? wallNetArea(perimeter.value.value, d.height, [opened]) : perimeter
  const wallArea: Result<MetreResult> = wallRaw.ok
    ? ok({
        ...wallRaw.value,
        formula: 'P × H − ouvertures',
        params: { P: perimeter.ok ? perimeter.value.value : 0, H: d.height, ouvertures: opened },
      })
    : wallRaw

  return {
    floorArea: rectArea(d.length, d.width),
    perimeter,
    wallArea,
    volume: boxVolume(d.length, d.width, d.height),
    openingsArea: opened,
  }
}

/** Somme des surfaces au sol valides. */
export function totalFloorArea(rooms: readonly RoomDims[]): number {
  return roundQty(
    rooms.reduce((sum, r) => {
      const a = rectArea(r.length, r.width)
      return a.ok ? sum + a.value.value : sum
    }, 0),
  )
}

const dimFormat = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 })

/** « 6,4 × 4,8 × 2,8 m » */
export const formatDims = (d: Pick<RoomDims, 'length' | 'width' | 'height'>): string =>
  `${dimFormat.format(d.length)} × ${dimFormat.format(d.width)} × ${dimFormat.format(d.height)}\u00a0m`

export const formatParam = (n: number): string => dimFormat.format(n)