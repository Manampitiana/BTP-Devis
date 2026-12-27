/**
 * Géométrie 3D d'un plan, construite à partir du MÊME PlanDocument que le dessin 2D (jamais d'un second plan : les deux
 * vues ne peuvent pas diverger). Module pur, sans three.js : il produit des boîtes et des polygones en millimètres ; le
 * composant Plan3D les transforme en objets WebGL. Cela permet de vérifier la géométrie par des tests.
 *
 * Repère : x et y du plan = x et z de la scène (le haut du plan est le nord, soit -z), la hauteur est y. Unité : mm.
 * Les ouvertures sont réellement percées : un mur est découpé en tronçons pleins, en allèges sous les fenêtres et en
 * linteaux au-dessus des portes et fenêtres ; les fenêtres reçoivent un vitrage mince.
 */
import { DEFAULT_ROOM_HEIGHT, wallLength, type Pt, type PlanDocument } from './plan'
import { buildFurniture, type FurnitureKind } from './planFurniture'
import { roomKindOf } from './planGenerator'

export type BoxKind = 'wall-exterior' | 'wall-interior' | 'glass' | 'furniture' | 'roof' | 'slab' | 'stair'

export interface Box3 {
  kind: BoxKind
  /** Centre de la boîte (mm), y = hauteur. */
  cx: number
  cy: number
  cz: number
  /** Dimensions le long de x, y (hauteur) et z avant rotation. */
  sx: number
  sy: number
  sz: number
  /** Rotation autour de l'axe vertical (radians). */
  rotY: number
  /** Meuble : sa nature, pour le coloriser. */
  furniture?: FurnitureKind
}

export interface Floor3 {
  roomId: string
  name: string
  /** Contour au sol (mm), mêmes coordonnées que le plan. */
  points: Pt[]
  /** Altitude du sol de ce niveau (mm). */
  z: number
}

/** Toit à deux pentes : rectangle au sol, faîtage le long du plus grand côté. */
export interface Roof3 {
  minX: number
  minY: number
  maxX: number
  maxY: number
  /** Altitude de l'égout (mm) et hauteur du faîtage au-dessus (mm). */
  baseZ: number
  rise: number
  /** Direction du faîtage : le long de x ou de y du plan. */
  ridge: 'x' | 'y'
}

export interface Model3D {
  boxes: Box3[]
  floors: Floor3[]
  roofs: Roof3[]
  /** Hauteur des murs (mm). */
  height: number
  /** Bloc principal (pièces fermées, murs compris) : sert à aligner les niveaux, un balcon en saillie n'en fait pas partie. */
  core: { minX: number; minY: number; maxX: number; maxY: number }
  /** Rectangle englobant du bâtiment (mm, murs compris) et centre de la scène. */
  bounds: { minX: number; minY: number; maxX: number; maxY: number }
}

/** Hauteur d'un meuble (mm) : suffisant pour reconnaître chaque objet en maquette. */
const FURNITURE_HEIGHT: Record<FurnitureKind, number> = {
  bed: 500, 'bed-single': 500, wardrobe: 2000, sofa: 800, table: 750, counter: 900, bath: 550, shower: 60, basin: 850, wc: 400, desk: 750,
}

const GLASS_THICKNESS = 24
const ROOF_THICKNESS = 150
/** Hauteur du garde-corps d'une terrasse : ses murs extérieurs ne montent pas jusqu'au plafond. */
const RAILING_HEIGHT = 1100

export function buildModel3D(doc: PlanDocument, options: { furniture?: boolean; roof?: boolean } = {}): Model3D {
  const height = doc.rooms.length > 0 ? Math.max(...doc.rooms.map((r) => r.height)) : DEFAULT_ROOM_HEIGHT
  const boxes: Box3[] = []
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity

  const openingsByWall = new Map<string, typeof doc.openings>()
  for (const o of doc.openings) openingsByWall.set(o.wallId, [...(openingsByWall.get(o.wallId) ?? []), o])

  for (const w of doc.walls) {
    const len = wallLength(w)
    if (len <= 0) continue
    const half = w.thickness / 2
    for (const p of [w.a, w.b]) { minX = Math.min(minX, p[0] - half); maxX = Math.max(maxX, p[0] + half); minY = Math.min(minY, p[1] - half); maxY = Math.max(maxY, p[1] + half) }
    const ux = (w.b[0] - w.a[0]) / len
    const uy = (w.b[1] - w.a[1]) / len
    const rotY = -Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0])
    const kind: BoxKind = w.kind === 'exterior' ? 'wall-exterior' : 'wall-interior'
    // Tronçons de ce mur extérieur qui bordent une terrasse : abaissés à la hauteur d'un garde-corps.
    const lows: Array<[number, number]> = []
    if (w.kind === 'exterior') {
      const horizontal = w.a[1] === w.b[1]
      const axis = horizontal ? w.a[1] : w.a[0]
      const a0 = horizontal ? w.a[0] : w.a[1]
      const dir = (horizontal ? w.b[0] - w.a[0] : w.b[1] - w.a[1]) >= 0 ? 1 : -1
      for (const r of doc.rooms) {
        if (roomKindOf(r.name) !== 'terrace') continue
        const xs = r.points.map((p) => p[0]), ys = r.points.map((p) => p[1])
        const faces = horizontal ? [Math.min(...ys), Math.max(...ys)] : [Math.min(...xs), Math.max(...xs)]
        if (!faces.some((f) => Math.abs(f - axis) <= 150)) continue
        const lo = horizontal ? Math.min(...xs) : Math.min(...ys)
        const hi = horizontal ? Math.max(...xs) : Math.max(...ys)
        const s = [(lo - a0) * dir, (hi - a0) * dir].sort((p, q) => p - q)
        lows.push([Math.max(0, s[0]), Math.min(len, s[1])])
      }
    }
    // Boîte posée sur le mur : de s0 à s1 le long de l'axe, de z0 à z1 en hauteur (coupée aux limites des terrasses).
    const piece = (s0: number, s1: number, z0: number, z1: number, k: BoxKind, thickness = w.thickness) => {
      if (s1 - s0 <= 0 || z1 - z0 <= 0) return
      const cuts = [s0, s1, ...lows.flat()].filter((v) => v >= s0 && v <= s1).sort((p, q) => p - q)
      for (let i = 0; i + 1 < cuts.length; i++) {
        const a = cuts[i], b = cuts[i + 1]
        if (b - a <= 0) continue
        const low = k !== 'glass' && lows.some(([x, y]) => (a + b) / 2 > x && (a + b) / 2 < y)
        const top = low ? Math.min(z1, RAILING_HEIGHT) : z1
        if (top <= z0) continue
        const mid = (a + b) / 2
        boxes.push({ kind: k, cx: w.a[0] + ux * mid, cy: (z0 + top) / 2, cz: w.a[1] + uy * mid, sx: b - a, sy: top - z0, sz: thickness, rotY })
      }
    }

    const ops = [...(openingsByWall.get(w.id) ?? [])].sort((a, b) => a.offset - b.offset)
    let cursor = 0
    for (const o of ops) {
      const from = Math.max(cursor, o.offset)
      const to = Math.min(len, o.offset + o.width)
      piece(cursor, from, 0, height, kind) // tronçon plein avant l'ouverture
      if (to > from) {
        const sill = Math.min(height, o.sill)
        const head = Math.min(height, o.sill + o.height)
        piece(from, to, 0, sill, kind) // allège sous une fenêtre
        piece(from, to, head, height, kind) // linteau au-dessus
        if (o.kind === 'window') piece(from, to, sill, head, 'glass', GLASS_THICKNESS)
      }
      cursor = Math.max(cursor, to)
    }
    piece(cursor, len, 0, height, kind)
  }

  for (const r of doc.rooms) for (const p of r.points) { minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]); minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]) }
  if (!Number.isFinite(minX)) { minX = 0; minY = 0; maxX = 1000; maxY = 1000 }

  if (options.furniture !== false) {
    for (const f of buildFurniture(doc)) {
      const h = FURNITURE_HEIGHT[f.kind]
      boxes.push({ kind: 'furniture', furniture: f.kind, cx: f.x + f.w / 2, cy: h / 2, cz: f.y + f.h / 2, sx: f.w, sy: h, sz: f.h, rotY: 0 })
    }
  }

  if (options.roof !== false && doc.walls.length > 0) {
    boxes.push({ kind: 'roof', cx: (minX + maxX) / 2, cy: height + ROOF_THICKNESS / 2, cz: (minY + maxY) / 2, sx: maxX - minX + 300, sy: ROOF_THICKNESS, sz: maxY - minY + 300, rotY: 0 })
  }

  const closed = doc.rooms.filter((r) => roomKindOf(r.name) !== 'terrace')
  const core = closed.length > 0
    ? { minX: Math.min(...closed.flatMap((r) => r.points.map((p) => p[0]))) - 200, minY: Math.min(...closed.flatMap((r) => r.points.map((p) => p[1]))) - 200, maxX: Math.max(...closed.flatMap((r) => r.points.map((p) => p[0]))) + 200, maxY: Math.max(...closed.flatMap((r) => r.points.map((p) => p[1]))) + 200 }
    : { minX, minY, maxX, maxY }
  return { boxes, floors: doc.rooms.map((r) => ({ roomId: r.id, name: r.name, points: r.points, z: 0 })), roofs: [], height, core, bounds: { minX, minY, maxX, maxY } }
}

/** Volume d'une boîte en mm³. */
export const boxVolume = (b: Box3): number => b.sx * b.sy * b.sz

// ---------------------------------------------------------------------------------------------------------------------
// Maison complète : tous les niveaux superposés, avec dalles et toit

/** Épaisseur de la dalle entre deux niveaux (mm). */
export const SLAB_THICKNESS = 200
/** Débord du toit (mm) et pente (hauteur du faîtage / demi-largeur). */
const ROOF_OVERHANG = 300
const ROOF_SLOPE = 0.5

export interface HouseLevel {
  id: string
  name: string
  /** Ordre de bas en haut (0 : rez-de-chaussée). */
  order: number
  doc: PlanDocument
}

export interface HouseOptions {
  roof?: 'none' | 'flat' | 'gable'
  furniture?: boolean
  /** Les niveaux sont recalés sur le coin nord-ouest du rez-de-chaussée, ou centrés sur lui. Les plans sont indépendants : c'est une présentation. */
  align?: 'corner' | 'center'
  /** Niveaux masqués (pour voir à l'intérieur de ceux du dessous). Les altitudes ne changent pas. */
  hidden?: ReadonlySet<string>
}

export function translateModel(m: Model3D, dx: number, dy: number, dz: number): Model3D {
  return {
    boxes: m.boxes.map((b) => ({ ...b, cx: b.cx + dx, cz: b.cz + dy, cy: b.cy + dz })),
    floors: m.floors.map((f) => ({ ...f, points: f.points.map((p): Pt => [p[0] + dx, p[1] + dy]), z: f.z + dz })),
    roofs: m.roofs.map((r) => ({ ...r, minX: r.minX + dx, maxX: r.maxX + dx, minY: r.minY + dy, maxY: r.maxY + dy, baseZ: r.baseZ + dz })),
    height: m.height,
    core: { minX: m.core.minX + dx, maxX: m.core.maxX + dx, minY: m.core.minY + dy, maxY: m.core.maxY + dy },
    bounds: { minX: m.bounds.minX + dx, maxX: m.bounds.maxX + dx, minY: m.bounds.minY + dy, maxY: m.bounds.maxY + dy },
  }
}

/** Superpose les niveaux (altitude = somme des hauteurs et des dalles du dessous), ajoute les dalles et le toit du dernier niveau. */
export function buildHouse3D(levels: readonly HouseLevel[], options: HouseOptions = {}): Model3D {
  const sorted = [...levels].filter((l) => l.doc.walls.length > 0).sort((a, b) => a.order - b.order)
  const out: Model3D = { boxes: [], floors: [], roofs: [], height: 0, core: { minX: 0, minY: 0, maxX: 1000, maxY: 1000 }, bounds: { minX: 0, minY: 0, maxX: 1000, maxY: 1000 } }
  if (sorted.length === 0) return out
  const models = sorted.map((l) => buildModel3D(l.doc, { furniture: options.furniture, roof: false }))
  const ref = models[0].core
  let z = 0
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  let top: { id: string; bounds: Model3D['bounds']; z: number; height: number } | null = null
  let previous: Model3D['bounds'] | null = null

  models.forEach((m, i) => {
    const id = sorted[i].id
    const dx = options.align === 'center' ? (ref.minX + ref.maxX) / 2 - (m.core.minX + m.core.maxX) / 2 : ref.minX - m.core.minX
    const dy = options.align === 'center' ? (ref.minY + ref.maxY) / 2 - (m.core.minY + m.core.maxY) / 2 : ref.minY - m.core.minY
    const placed = translateModel(m, dx, dy, z)
    const stairs = stairShafts(sorted[i].doc, dx, dy)
    if (!options.hidden?.has(id)) {
      out.boxes.push(...placed.boxes)
      // Au-dessus du rez-de-chaussée, la cage d'escalier est un vide : pas de sol dans la trémie.
      out.floors.push(...placed.floors.filter((f) => i === 0 || !stairs.some((st) => st.name === f.name && st.id === f.roomId)))
      if (i > 0 && previous !== null) {
        // Dalle sous ce niveau : elle couvre le niveau du dessous et celui-ci, percée de la trémie de l'escalier.
        const x0 = Math.min(previous.minX, placed.bounds.minX), x1 = Math.max(previous.maxX, placed.bounds.maxX)
        const y0 = Math.min(previous.minY, placed.bounds.minY), y1 = Math.max(previous.maxY, placed.bounds.maxY)
        const hole = stairs[0]?.rect
        const strip = (a0: number, b0: number, a1: number, b1: number) => {
          if (a1 - a0 <= 0 || b1 - b0 <= 0) return
          out.boxes.push({ kind: 'slab', cx: (a0 + a1) / 2, cy: z - SLAB_THICKNESS / 2, cz: (b0 + b1) / 2, sx: a1 - a0, sy: SLAB_THICKNESS, sz: b1 - b0, rotY: 0 })
        }
        if (hole && hole.x >= x0 && hole.x + hole.w <= x1 && hole.y >= y0 && hole.y + hole.h <= y1) {
          strip(x0, y0, hole.x, y1) // à gauche de la trémie
          strip(hole.x + hole.w, y0, x1, y1) // à droite
          strip(hole.x, y0, hole.x + hole.w, hole.y) // au-dessus
          strip(hole.x, hole.y + hole.h, hole.x + hole.w, y1) // en dessous
        } else strip(x0, y0, x1, y1)
      }
      // Escalier de ce niveau jusqu'à l'étage au-dessus (s'il y en a un).
      if (i + 1 < sorted.length) for (const st of stairs) out.boxes.push(...stairBoxes(st.rect, st.front, z, m.height + SLAB_THICKNESS))
      top = { id, bounds: placed.bounds, z, height: m.height }
    }
    minX = Math.min(minX, placed.bounds.minX); maxX = Math.max(maxX, placed.bounds.maxX)
    minY = Math.min(minY, placed.bounds.minY); maxY = Math.max(maxY, placed.bounds.maxY)
    previous = placed.bounds
    z += m.height + SLAB_THICKNESS
  })

  // Le toit couvre le dernier niveau de la maison, et seulement s'il est affiché.
  const lastId = sorted[sorted.length - 1].id
  if (top !== null && (top as { id: string }).id === lastId && options.roof !== 'none') {
    const t = top as { id: string; bounds: Model3D['bounds']; z: number; height: number }
    const x0 = t.bounds.minX - ROOF_OVERHANG, x1 = t.bounds.maxX + ROOF_OVERHANG
    const y0 = t.bounds.minY - ROOF_OVERHANG, y1 = t.bounds.maxY + ROOF_OVERHANG
    if (options.roof === 'gable') {
      const ridge: 'x' | 'y' = x1 - x0 >= y1 - y0 ? 'x' : 'y'
      const span = ridge === 'x' ? y1 - y0 : x1 - x0
      out.roofs.push({ minX: x0, minY: y0, maxX: x1, maxY: y1, baseZ: t.z + t.height, rise: Math.round((span / 2) * ROOF_SLOPE), ridge })
    } else {
      out.boxes.push({ kind: 'roof', cx: (x0 + x1) / 2, cy: t.z + t.height + ROOF_THICKNESS / 2, cz: (y0 + y1) / 2, sx: x1 - x0, sy: ROOF_THICKNESS, sz: y1 - y0, rotY: 0 })
    }
  }
  out.height = z - SLAB_THICKNESS
  out.bounds = { minX, minY, maxX, maxY }
  out.core = { minX: ref.minX, maxX: ref.maxX, minY: ref.minY, maxY: ref.maxY }
  return out
}

// ---------------------------------------------------------------------------------------------------------------------
// Escalier en U

export type Side = 'N' | 'S' | 'E' | 'W'

interface StairShaft { id: string; name: string; rect: { x: number; y: number; w: number; h: number }; front: Side }

/** Pièces « escalier » d'un plan, décalées de (dx, dy), avec le côté qui touche le couloir (le départ et l'arrivée des volées). */
function stairShafts(doc: PlanDocument, dx: number, dy: number): StairShaft[] {
  const box = (pts: readonly Pt[]) => ({ x: Math.min(...pts.map((p) => p[0])), y: Math.min(...pts.map((p) => p[1])), w: Math.max(...pts.map((p) => p[0])) - Math.min(...pts.map((p) => p[0])), h: Math.max(...pts.map((p) => p[1])) - Math.min(...pts.map((p) => p[1])) })
  const corridors = doc.rooms.filter((r) => roomKindOf(r.name) === 'corridor').map((r) => box(r.points))
  return doc.rooms.filter((r) => roomKindOf(r.name) === 'stairs').map((r) => {
    const b = box(r.points)
    const overlap = (a0: number, a1: number, c0: number, c1: number) => Math.max(0, Math.min(a1, c1) - Math.max(a0, c0))
    const score: Record<Side, number> = { N: 0, S: 0, E: 0, W: 0 }
    for (const c of corridors) {
      if (Math.abs(c.y + c.h - b.y) <= 300) score.N += overlap(b.x, b.x + b.w, c.x, c.x + c.w)
      if (Math.abs(c.y - (b.y + b.h)) <= 300) score.S += overlap(b.x, b.x + b.w, c.x, c.x + c.w)
      if (Math.abs(c.x + c.w - b.x) <= 300) score.W += overlap(b.y, b.y + b.h, c.y, c.y + c.h)
      if (Math.abs(c.x - (b.x + b.w)) <= 300) score.E += overlap(b.y, b.y + b.h, c.y, c.y + c.h)
    }
    const front = (['S', 'N', 'E', 'W'] as Side[]).reduce((a, k) => (score[k] > score[a] ? k : a), 'S' as Side)
    return { id: r.id, name: r.name, rect: { x: b.x + dx, y: b.y + dy, w: b.w, h: b.h }, front }
  })
}

/**
 * Escalier en U dans une cage : deux volées côte à côte de 8 marches chacune, reliées par un demi-palier au fond. Départ et arrivée sont
 * du côté « front » (celui du couloir). `rise` = hauteur à monter (niveau + dalle), `z0` = altitude du départ. Marches en boîtes, en mm.
 */
export function stairBoxes(rect: { x: number; y: number; w: number; h: number }, front: Side, z0: number, rise: number): Box3[] {
  const along = front === 'N' || front === 'S' ? rect.h : rect.w // profondeur de la cage, du départ vers le fond
  const across = front === 'N' || front === 'S' ? rect.w : rect.h
  const gap = 200
  const flightW = (across - gap) / 2
  const landing = Math.round(across / 2)
  const flightLen = along - landing
  const steps = 8
  const tread = flightLen / steps
  const riser = rise / (2 * steps)
  const out: Box3[] = []
  // (u, v) : u de 0 (côté couloir) à along, v de 0 à across. On convertit en coordonnées du plan selon le côté.
  const put = (u0: number, u1: number, v0: number, v1: number, top: number) => {
    let x0: number, x1: number, y0: number, y1: number
    if (front === 'S') { x0 = rect.x + v0; x1 = rect.x + v1; y0 = rect.y + rect.h - u1; y1 = rect.y + rect.h - u0 }
    else if (front === 'N') { x0 = rect.x + v0; x1 = rect.x + v1; y0 = rect.y + u0; y1 = rect.y + u1 }
    else if (front === 'E') { y0 = rect.y + v0; y1 = rect.y + v1; x0 = rect.x + rect.w - u1; x1 = rect.x + rect.w - u0 }
    else { y0 = rect.y + v0; y1 = rect.y + v1; x0 = rect.x + u0; x1 = rect.x + u1 }
    out.push({ kind: 'stair', cx: (x0 + x1) / 2, cy: z0 + top / 2, cz: (y0 + y1) / 2, sx: x1 - x0, sy: top, sz: y1 - y0, rotY: 0 })
  }
  for (let i = 1; i <= steps; i++) put((i - 1) * tread, i * tread, 0, flightW, i * riser) // première volée, du couloir vers le fond
  put(flightLen, along, 0, across, steps * riser) // demi-palier
  for (let j = steps + 1; j <= 2 * steps; j++) put(flightLen - (j - steps) * tread, flightLen - (j - steps - 1) * tread, flightW + gap, across, j * riser) // seconde volée, retour
  return out
}