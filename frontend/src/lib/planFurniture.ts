/**
 * Mobilier INDICATIF d'un plan : lit, armoire, canapé, plan de travail, sanitaires…
 *
 * Calculé à la demande à partir du plan (pièces + ouvertures) : il n'est ni stocké ni envoyé au serveur, donc il ne peut
 * jamais fausser le métré. Règles : le meuble reste dans la pièce, ne chevauche aucun autre meuble ni le balayage d'une
 * porte ou d'un passage, et un meuble qui ne tient pas est simplement omis (jamais de chevauchement pour « faire tenir »).
 * Seules les pièces rectangulaires à côtés horizontaux et verticaux sont meublées. Déterministe. Unité : mm.
 */
import { roomKindOf, swingBox, type Box, type RoomKind } from './planGenerator'
import type { PlanDocument, PlanRoom } from './plan'

export type FurnitureKind = 'bed' | 'bed-single' | 'wardrobe' | 'sofa' | 'table' | 'counter' | 'bath' | 'shower' | 'basin' | 'wc' | 'desk'
export type Side = 'N' | 'S' | 'E' | 'W'

export interface FurnitureItem {
  id: string
  roomId: string
  kind: FurnitureKind
  x: number
  y: number
  w: number
  h: number
  /** Côté de la pièce contre lequel le meuble est adossé (null : posé librement). */
  back: Side | null
}

export interface Rect { x: number; y: number; w: number; h: number }

/** Rectangle d'une pièce à quatre côtés horizontaux et verticaux ; sinon null. */
export function rectOfRoom(room: PlanRoom): Rect | null {
  if (room.points.length !== 4) return null
  const xs = [...new Set(room.points.map((p) => p[0]))]
  const ys = [...new Set(room.points.map((p) => p[1]))]
  if (xs.length !== 2 || ys.length !== 2) return null
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.abs(xs[1] - xs[0]), h: Math.abs(ys[1] - ys[0]) }
}

interface Spec {
  kind: FurnitureKind
  /** Dimension le long du mur et profondeur perpendiculaire au mur (adossé) ; ou largeur × profondeur (libre). */
  across: number | readonly number[]
  depth: number
  mode: 'wall' | 'free'
  /** Plus petit côté de pièce exigé pour placer ce meuble. */
  minRoomSide?: number
  minRoomAreaMm2?: number
  /** Centré le long du mur (lit) plutôt que dans un angle. */
  centered?: boolean
  /** Dégagement à garder autour d'un meuble libre. */
  margin?: number
}

const SPECS: Partial<Record<RoomKind, Spec[]>> = {
  bedroom: [
    { kind: 'bed', across: 1600, depth: 2000, mode: 'wall', centered: true, minRoomSide: 2800, minRoomAreaMm2: 9_000_000 },
    { kind: 'bed-single', across: 900, depth: 2000, mode: 'wall', centered: true },
    { kind: 'wardrobe', across: [1800, 1200, 900], depth: 600, mode: 'wall' },
  ],
  living: [
    { kind: 'sofa', across: [2200, 1800], depth: 900, mode: 'wall' },
    { kind: 'table', across: 1600, depth: 900, mode: 'free', margin: 600, minRoomAreaMm2: 16_000_000 },
  ],
  kitchen: [{ kind: 'counter', across: [3000, 2400, 1800, 1200], depth: 600, mode: 'wall' }],
  bath: [
    { kind: 'wc', across: 400, depth: 700, mode: 'wall' },
    { kind: 'basin', across: 600, depth: 450, mode: 'wall' },
    { kind: 'shower', across: 900, depth: 900, mode: 'wall' },
  ],
  wc: [
    { kind: 'wc', across: 400, depth: 700, mode: 'wall' },
    { kind: 'basin', across: 350, depth: 300, mode: 'wall' },
  ],
  office: [{ kind: 'desk', across: 1400, depth: 700, mode: 'wall' }],
}

const overlaps = (a: Box, b: Box): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1
const boxOf = (r: Rect, grow = 0): Box => ({ x0: r.x - grow, y0: r.y - grow, x1: r.x + r.w + grow, y1: r.y + r.h + grow })
const STEP = 100

function candidatesAlong(room: Rect, side: Side, across: number, depth: number, centered: boolean): Array<{ rect: Rect; back: Side }> {
  const horizontal = side === 'N' || side === 'S'
  const wallLen = horizontal ? room.w : room.h
  if (across > wallLen) return []
  const positions: number[] = []
  for (let p = 0; p + across <= wallLen; p += STEP) positions.push(p)
  if (positions[positions.length - 1] !== wallLen - across) positions.push(wallLen - across)
  if (centered) {
    const mid = (wallLen - across) / 2
    positions.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid) || a - b)
  }
  return positions.map((p) => {
    const rect: Rect = horizontal
      ? { x: room.x + p, y: side === 'N' ? room.y : room.y + room.h - depth, w: across, h: depth }
      : { x: side === 'W' ? room.x : room.x + room.w - depth, y: room.y + p, w: depth, h: across }
    return { rect, back: side }
  })
}

/** Meubles indicatifs de toutes les pièces rectangulaires du plan. */
export function buildFurniture(doc: PlanDocument): FurnitureItem[] {
  const out: FurnitureItem[] = []
  // Balayage des portes et passages : zone à garder libre, où qu'elle tombe.
  const walls = new Map(doc.walls.map((w) => [w.id, w]))
  const clear: Box[] = []
  // Fenêtres : un meuble haut (armoire) ne doit pas les masquer. Zone = largeur de la fenêtre, 600 mm de part et d'autre du mur.
  const windowZones: Box[] = []
  for (const o of doc.openings) {
    const w = walls.get(o.wallId)
    if (!w) continue
    if (o.kind === 'window') {
      const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1])
      const ux = (w.b[0] - w.a[0]) / len, uy = (w.b[1] - w.a[1]) / len
      const p0 = [w.a[0] + ux * o.offset, w.a[1] + uy * o.offset]
      const p1 = [w.a[0] + ux * (o.offset + o.width), w.a[1] + uy * (o.offset + o.width)]
      windowZones.push({
        x0: Math.min(p0[0], p1[0]) - (Math.abs(uy) > 0.5 ? 600 : 0), x1: Math.max(p0[0], p1[0]) + (Math.abs(uy) > 0.5 ? 600 : 0),
        y0: Math.min(p0[1], p1[1]) - (Math.abs(ux) > 0.5 ? 600 : 0), y1: Math.max(p0[1], p1[1]) + (Math.abs(ux) > 0.5 ? 600 : 0),
      })
    } else clear.push(swingBox(w, o))
  }

  for (const room of doc.rooms) {
    const R = rectOfRoom(room)
    const specs = SPECS[roomKindOf(room.name)]
    if (!R || !specs) continue
    const placed: Box[] = []
    const ok = (r: Rect, margin = 0, tall = false): boolean => {
      const b = boxOf(r)
      if (b.x0 < R.x || b.y0 < R.y || b.x1 > R.x + R.w || b.y1 > R.y + R.h) return false
      if (clear.some((c) => overlaps(b, c))) return false
      if (tall && windowZones.some((z) => overlaps(b, z))) return false
      const grown = boxOf(r, margin)
      return !placed.some((p) => overlaps(grown, p))
    }
    const sides = (['N', 'S', 'W', 'E'] as const).slice().sort((a, b) => {
      const len = (s: Side) => (s === 'N' || s === 'S' ? R.w : R.h)
      return len(b) - len(a)
    })
    let n = 0
    const put = (spec: Spec, rect: Rect, back: Side | null) => {
      placed.push(boxOf(rect))
      out.push({ id: `${room.id}-f${++n}`, roomId: room.id, kind: spec.kind, x: rect.x, y: rect.y, w: rect.w, h: rect.h, back })
    }

    for (const spec of specs) {
      if (spec.minRoomSide !== undefined && Math.min(R.w, R.h) < spec.minRoomSide) continue
      if (spec.minRoomAreaMm2 !== undefined && R.w * R.h < spec.minRoomAreaMm2) continue
      // Un lit simple n'est proposé que si le lit double n'a pas pu être placé.
      if (spec.kind === 'bed-single' && out.some((f) => f.roomId === room.id && f.kind === 'bed')) continue
      let done = false
      if (spec.mode === 'wall') {
        const sizes = Array.isArray(spec.across) ? spec.across : [spec.across as number]
        for (const across of sizes) {
          for (const side of sides) {
            const hit = candidatesAlong(R, side, across, spec.depth, spec.centered === true).find((c) => ok(c.rect, 0, spec.kind === 'wardrobe'))
            if (hit) { put(spec, hit.rect, hit.back); done = true; break }
          }
          if (done) break
        }
      } else {
        const w = spec.across as number
        const margin = spec.margin ?? 0
        const cx = R.x + R.w / 2
        const cy = R.y + R.h / 2
        const spots: Rect[] = []
        for (let x = R.x + margin; x + w <= R.x + R.w - margin; x += STEP) for (let y = R.y + margin; y + spec.depth <= R.y + R.h - margin; y += STEP) spots.push({ x, y, w, h: spec.depth })
        spots.sort((a, b) => Math.hypot(a.x + a.w / 2 - cx, a.y + a.h / 2 - cy) - Math.hypot(b.x + b.w / 2 - cx, b.y + b.h / 2 - cy) || a.y - b.y || a.x - b.x)
        const hit = spots.find((r) => ok(r, margin))
        if (hit) { put(spec, hit, null); done = true }
      }
    }
  }
  return out
}