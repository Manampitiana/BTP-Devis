/**
 * Plan d'un niveau : modèle, validation, calculs géométriques et plan de départ généré à partir des pièces.
 *
 * Toutes les mesures sont des ENTIERS en MILLIMÈTRES (aucun nombre flottant dans une coordonnée) ; l'axe y descend, comme à
 * l'écran. Un mur est un segment (son axe) avec une épaisseur. Une ouverture est posée sur UN mur (distance depuis le
 * point a). Une pièce est un polygone fermé : sa limite intérieure, c'est-à-dire les faces finies des murs.
 *
 * Le serveur est la référence : App\Support\Plan\PlanRules en est la copie fidèle, et tests/Unit/PlanVectorsTest.php rejoue
 * les cas produits par ce fichier (verification/gen-plan-vectors.ts). Toute modification ici se reporte là-bas, puis on
 * régénère les cas. Les messages d'erreur sont identiques des deux côtés.
 *
 * Limite assumée : le contrôle de chevauchement de deux pièces repose sur les croisements de côtés, les sommets et les
 * milieux de côtés ; il couvre les plans réels (pièces rectilignes), pas deux polygones concaves enchevêtrés à dessein.
 * Un plan n'est pas un justificatif de structure : voir cahier des charges, 2.3.
 */

export type Pt = [number, number]
export type WallKind = 'exterior' | 'interior'
export type OpeningKind = 'door' | 'window' | 'other'

export interface PlanWall { id: string; a: Pt; b: Pt; thickness: number; kind: WallKind }
export interface PlanOpening { id: string; wallId: string; offset: number; width: number; height: number; sill: number; kind: OpeningKind; label?: string }
export interface PlanRoom { id: string; name: string; points: Pt[]; height: number; roomId?: string }
export interface PlanDocument { walls: PlanWall[]; openings: PlanOpening[]; rooms: PlanRoom[] }

/** Bornes (mm) : une saisie hors de ces bornes est une erreur, pas un plan « bizarre » accepté. */
export const LIMITS = {
  maxCoord: 200_000,
  minWall: 100,
  minThickness: 50,
  maxThickness: 1000,
  minOpeningWidth: 300,
  maxOpeningWidth: 6000,
  minOpeningHeight: 300,
  maxOpeningHeight: 4000,
  maxSill: 3000,
  minRoomHeight: 1800,
  maxRoomHeight: 6000,
  minRoomArea2: 1_000_000, // double de la surface en mm² : 0,5 m²
  maxWalls: 400,
  maxOpenings: 600,
  maxRooms: 100,
  maxRoomPoints: 100,
  maxNameLength: 190,
  maxErrors: 20,
} as const

/** Un mur est « adjacent » à un côté de pièce si les deux sont parallèles et si l'axe du mur est à moins de l'épaisseur/2 + ce jeu (mm). */
export const ADJACENT_TOLERANCE = 5
/** Recouvrement minimal (mm) pour qu'un mur compte comme adjacent à un côté. */
export const MIN_OVERLAP = 1
/** Un côté de pièce est « sans mur » si moins que sa longueur moins ce jeu (mm) est couvert. */
export const COVER_TOLERANCE = 10
export const DEFAULT_ROOM_HEIGHT = 2800
export const DEFAULT_THICKNESS = { exterior: 200, interior: 100 } as const

const ID = /^[A-Za-z0-9_-]{1,40}$/
const UUID = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/
const WALL_KINDS: readonly string[] = ['exterior', 'interior']
const OPENING_KINDS: readonly string[] = ['door', 'window', 'other']

export const round3 = (n: number): number => Math.floor(n * 1000 + 0.5) / 1000
const roundInt = (n: number): number => Math.floor(n + 0.5)

const isInt = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n)
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const codePoints = (s: string): number => [...s].length
const blank = (s: string): boolean => /^[ \t\r\n]*$/.test(s)

// ---------------------------------------------------------------------------------------------------------------------
// Géométrie élémentaire (entiers : les produits restent sous 2^53 pour des coordonnées à 200 m)

export const dist = (a: Pt, b: Pt): number => Math.sqrt((b[0] - a[0]) * (b[0] - a[0]) + (b[1] - a[1]) * (b[1] - a[1]))
export const wallLength = (w: PlanWall): number => dist(w.a, w.b)
const cross = (ax: number, ay: number, bx: number, by: number): number => ax * by - ay * bx
const sign = (n: number): number => (n > 0 ? 1 : n < 0 ? -1 : 0)
const orient = (p: Pt, q: Pt, r: Pt): number => sign(cross(q[0] - p[0], q[1] - p[1], r[0] - p[0], r[1] - p[1]))
const samePt = (p: Pt, q: Pt): boolean => p[0] === q[0] && p[1] === q[1]

/** Le point r (aligné avec p et q) est-il sur le segment [p, q] ? */
function onSegment(p: Pt, q: Pt, r: Pt): boolean {
  return Math.min(p[0], q[0]) <= r[0] && r[0] <= Math.max(p[0], q[0]) && Math.min(p[1], q[1]) <= r[1] && r[1] <= Math.max(p[1], q[1])
}

/** Deux segments se touchent-ils (croisement, contact d'extrémité ou superposition) ? */
export function segmentsTouch(p1: Pt, p2: Pt, p3: Pt, p4: Pt): boolean {
  const o1 = orient(p1, p2, p3)
  const o2 = orient(p1, p2, p4)
  const o3 = orient(p3, p4, p1)
  const o4 = orient(p3, p4, p2)
  if (o1 !== o2 && o3 !== o4) return true
  if (o1 === 0 && onSegment(p1, p2, p3)) return true
  if (o2 === 0 && onSegment(p1, p2, p4)) return true
  if (o3 === 0 && onSegment(p3, p4, p1)) return true
  if (o4 === 0 && onSegment(p3, p4, p2)) return true
  return false
}

/** Croisement strict : les deux segments se coupent en un point intérieur aux deux. */
export function segmentsCross(p1: Pt, p2: Pt, p3: Pt, p4: Pt): boolean {
  const o1 = orient(p1, p2, p3)
  const o2 = orient(p1, p2, p4)
  const o3 = orient(p3, p4, p1)
  const o4 = orient(p3, p4, p2)
  return o1 !== 0 && o2 !== 0 && o3 !== 0 && o4 !== 0 && o1 !== o2 && o3 !== o4
}

/** Double de l'aire signée (formule du lacet), entier exact. */
export function area2Signed(points: readonly Pt[]): number {
  let s = 0
  for (let i = 0; i < points.length; i++) {
    const p = points[i]
    const q = points[(i + 1) % points.length]
    s += p[0] * q[1] - q[0] * p[1]
  }
  return s
}
export const area2 = (points: readonly Pt[]): number => Math.abs(area2Signed(points))

/** Polygone simple : points distincts, côtés qui ne se touchent qu'à leurs extrémités communes, sans demi-tour sur lui-même. */
export function isSimplePolygon(points: readonly Pt[]): boolean {
  const n = points.length
  if (n < 3) return false
  for (let i = 0; i < n; i++) if (samePt(points[i], points[(i + 1) % n])) return false
  for (let i = 0; i < n; i++) {
    // Deux côtés consécutifs ne doivent pas se replier l'un sur l'autre.
    const p = points[i]
    const q = points[(i + 1) % n]
    const r = points[(i + 2) % n]
    if (orient(p, q, r) === 0 && (q[0] - p[0]) * (r[0] - q[0]) + (q[1] - p[1]) * (r[1] - q[1]) < 0) return false
  }
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const adjacent = j === i + 1 || (i === 0 && j === n - 1)
      if (adjacent) continue
      if (segmentsTouch(points[i], points[(i + 1) % n], points[j], points[(j + 1) % n])) return false
    }
  }
  return true
}

/** 1 : strictement dedans, 0 : sur le bord, -1 : dehors. Coordonnées éventuellement doublées par l'appelant. */
export function pointInPolygon(pt: Pt, poly: readonly Pt[]): 1 | 0 | -1 {
  const n = poly.length
  let inside = false
  for (let i = 0; i < n; i++) {
    const a = poly[i]
    const b = poly[(i + 1) % n]
    if (orient(a, b, pt) === 0 && onSegment(a, b, pt)) return 0
    if (a[1] > pt[1] !== b[1] > pt[1]) {
      // abscisse du point d'intersection comparée à pt, sans division : produit en croix.
      const lhs = (pt[0] - a[0]) * (b[1] - a[1])
      const rhs = (b[0] - a[0]) * (pt[1] - a[1])
      if (b[1] > a[1] ? lhs < rhs : lhs > rhs) inside = !inside
    }
  }
  return inside ? 1 : -1
}

const doubled = (poly: readonly Pt[]): Pt[] => poly.map((p): Pt => [p[0] * 2, p[1] * 2])

/** Deux pièces se chevauchent-elles (partie commune de surface non nulle) ? Voir la limite annoncée en tête de fichier. */
export function roomsOverlap(a: readonly Pt[], b: readonly Pt[]): boolean {
  const na = a.length
  const nb = b.length
  for (let i = 0; i < na; i++) {
    for (let j = 0; j < nb; j++) {
      if (segmentsCross(a[i], a[(i + 1) % na], b[j], b[(j + 1) % nb])) return true
    }
  }
  const a2 = doubled(a)
  const b2 = doubled(b)
  const mids = (poly: readonly Pt[]): Pt[] => poly.map((p, i): Pt => [p[0] + poly[(i + 1) % poly.length][0], p[1] + poly[(i + 1) % poly.length][1]])
  for (const p of a2) if (pointInPolygon(p, b2) === 1) return true
  for (const p of b2) if (pointInPolygon(p, a2) === 1) return true
  for (const m of mids(a)) if (pointInPolygon(m, b2) === 1) return true
  for (const m of mids(b)) if (pointInPolygon(m, a2) === 1) return true
  // Pièces identiques (mêmes sommets) : aucun test ci-dessus ne la détecte.
  if (na === nb && area2(a) === area2(b)) {
    const key = (p: Pt) => `${p[0]},${p[1]}`
    const sa = new Set(a.map(key))
    if (b.every((p) => sa.has(key(p)))) return true
  }
  return false
}

// ---------------------------------------------------------------------------------------------------------------------
// Validation

const validPoint = (p: unknown): p is Pt =>
  Array.isArray(p) && p.length === 2 && isInt(p[0]) && isInt(p[1]) && Math.abs(p[0]) <= LIMITS.maxCoord && Math.abs(p[1]) <= LIMITS.maxCoord

/**
 * Liste des erreurs d'un plan (vide : valide). Le plan est une donnée venue du navigateur : rien n'est supposé, tout est
 * contrôlé, y compris les types.
 */
export function validatePlan(doc: unknown): string[] {
  const errors: string[] = []
  const push = (m: string) => { if (errors.length < LIMITS.maxErrors) errors.push(m) }

  if (!isObj(doc) || !Array.isArray(doc.walls) || !Array.isArray(doc.openings) || !Array.isArray(doc.rooms)) return ['Le plan est mal formé.']
  const { walls, openings, rooms } = doc as { walls: unknown[]; openings: unknown[]; rooms: unknown[] }
  if (walls.length > LIMITS.maxWalls) push(`Trop de murs (${LIMITS.maxWalls} au plus).`)
  if (openings.length > LIMITS.maxOpenings) push(`Trop d’ouvertures (${LIMITS.maxOpenings} au plus).`)
  if (rooms.length > LIMITS.maxRooms) push(`Trop de pièces (${LIMITS.maxRooms} au plus).`)
  if (errors.length > 0) return errors

  const idOk = (v: unknown, seen: Set<string>): v is string => {
    if (typeof v !== 'string' || !ID.test(v) || seen.has(v)) return false
    seen.add(v)
    return true
  }

  // --- Murs
  const wallById = new Map<string, PlanWall>()
  const wallSeen = new Set<string>()
  walls.forEach((raw) => {
    if (!isObj(raw)) return push('Un mur est mal formé.')
    if (!idOk(raw.id, wallSeen)) return push(`Identifiant de mur invalide ou en double (${String(raw.id)}).`)
    const id = raw.id as string
    if (!validPoint(raw.a) || !validPoint(raw.b)) return push(`Mur ${id} : coordonnées invalides (entiers en millimètres, à 200 m au plus de l’origine).`)
    const w = raw as unknown as PlanWall
    if (wallLength(w) < LIMITS.minWall) push(`Mur ${id} : longueur inférieure à ${LIMITS.minWall} mm.`)
    if (!isInt(raw.thickness) || raw.thickness < LIMITS.minThickness || raw.thickness > LIMITS.maxThickness) push(`Mur ${id} : épaisseur invalide (${LIMITS.minThickness} à ${LIMITS.maxThickness} mm).`)
    if (typeof raw.kind !== 'string' || !WALL_KINDS.includes(raw.kind)) push(`Mur ${id} : type invalide.`)
    wallById.set(id, w)
  })

  // Deux murs superposés doubleraient les longueurs et les ouvertures : refusés.
  const wallList = [...wallById.values()]
  for (let i = 0; i < wallList.length; i++) {
    for (let j = i + 1; j < wallList.length; j++) {
      const p = wallList[i]
      const q = wallList[j]
      if (wallLength(p) < LIMITS.minWall || wallLength(q) < LIMITS.minWall) continue
      const dx = p.b[0] - p.a[0]
      const dy = p.b[1] - p.a[1]
      if (cross(dx, dy, q.b[0] - q.a[0], q.b[1] - q.a[1]) !== 0) continue
      if (cross(dx, dy, q.a[0] - p.a[0], q.a[1] - p.a[1]) !== 0) continue
      const len = wallLength(p)
      const t1 = ((q.a[0] - p.a[0]) * dx + (q.a[1] - p.a[1]) * dy) / len
      const t2 = ((q.b[0] - p.a[0]) * dx + (q.b[1] - p.a[1]) * dy) / len
      if (Math.min(len, Math.max(t1, t2)) - Math.max(0, Math.min(t1, t2)) > MIN_OVERLAP) push(`Les murs ${p.id} et ${q.id} se superposent.`)
    }
  }

  // --- Ouvertures
  const openingSeen = new Set<string>()
  const byWall = new Map<string, PlanOpening[]>()
  openings.forEach((raw) => {
    if (!isObj(raw)) return push('Une ouverture est mal formée.')
    if (!idOk(raw.id, openingSeen)) return push(`Identifiant d’ouverture invalide ou en double (${String(raw.id)}).`)
    const id = raw.id as string
    const wall = typeof raw.wallId === 'string' ? wallById.get(raw.wallId) : undefined
    if (!wall) return push(`Ouverture ${id} : mur introuvable.`)
    if (typeof raw.kind !== 'string' || !OPENING_KINDS.includes(raw.kind)) push(`Ouverture ${id} : type invalide.`)
    const { width, height, sill, offset } = raw
    if (!isInt(width) || !isInt(height) || !isInt(sill) || width < LIMITS.minOpeningWidth || width > LIMITS.maxOpeningWidth || height < LIMITS.minOpeningHeight || height > LIMITS.maxOpeningHeight || sill < 0 || sill > LIMITS.maxSill) {
      return push(`Ouverture ${id} : dimensions invalides (largeur ${LIMITS.minOpeningWidth} à ${LIMITS.maxOpeningWidth} mm, hauteur ${LIMITS.minOpeningHeight} à ${LIMITS.maxOpeningHeight} mm, allège 0 à ${LIMITS.maxSill} mm).`)
    }
    if (!isInt(offset) || offset < 0) return push(`Ouverture ${id} : position invalide.`)
    if (offset + width > wallLength(wall)) return push(`Ouverture ${id} : dépasse du mur ${wall.id}.`)
    if (raw.label !== undefined && (typeof raw.label !== 'string' || codePoints(raw.label) > 100)) push(`Ouverture ${id} : libellé trop long (100 caractères au plus).`)
    const list = byWall.get(wall.id) ?? []
    for (const other of list) {
      if (offset < other.offset + other.width && other.offset < offset + width) push(`Ouverture ${id} : chevauche l’ouverture ${other.id}.`)
    }
    list.push(raw as unknown as PlanOpening)
    byWall.set(wall.id, list)
  })

  // --- Pièces
  const roomSeen = new Set<string>()
  const linked = new Set<string>()
  const valid: PlanRoom[] = []
  rooms.forEach((raw) => {
    if (!isObj(raw)) return push('Une pièce est mal formée.')
    if (!idOk(raw.id, roomSeen)) return push(`Identifiant de pièce invalide ou en double (${String(raw.id)}).`)
    const id = raw.id as string
    if (typeof raw.name !== 'string' || codePoints(raw.name) < 1 || codePoints(raw.name) > LIMITS.maxNameLength || blank(raw.name)) return push(`Pièce ${id} : nom manquant ou trop long (1 à ${LIMITS.maxNameLength} caractères).`)
    if (!Array.isArray(raw.points) || raw.points.length < 3 || raw.points.length > LIMITS.maxRoomPoints) return push(`Pièce ${id} : au moins 3 points (${LIMITS.maxRoomPoints} au plus).`)
    if (!raw.points.every(validPoint)) return push(`Pièce ${id} : coordonnées invalides (entiers en millimètres, à 200 m au plus de l’origine).`)
    const points = raw.points as Pt[]
    if (!isSimplePolygon(points)) return push(`Pièce ${id} : polygone invalide (points confondus, côtés qui se croisent ou se superposent).`)
    if (area2(points) < LIMITS.minRoomArea2) return push(`Pièce ${id} : surface inférieure à 0,5 m².`)
    if (!isInt(raw.height) || raw.height < LIMITS.minRoomHeight || raw.height > LIMITS.maxRoomHeight) return push(`Pièce ${id} : hauteur invalide (${LIMITS.minRoomHeight} à ${LIMITS.maxRoomHeight} mm).`)
    if (raw.roomId !== undefined) {
      if (typeof raw.roomId !== 'string' || !UUID.test(raw.roomId)) return push(`Pièce ${id} : lien vers une pièce du projet invalide.`)
      if (linked.has(raw.roomId.toLowerCase())) return push(`Pièce ${id} : la même pièce du projet est liée deux fois.`)
      linked.add(raw.roomId.toLowerCase())
    }
    valid.push(raw as unknown as PlanRoom)
  })
  for (let i = 0; i < valid.length; i++) {
    for (let j = i + 1; j < valid.length; j++) {
      if (roomsOverlap(valid[i].points, valid[j].points)) push(`Les pièces ${valid[i].id} et ${valid[j].id} se chevauchent.`)
    }
  }
  return errors
}

// ---------------------------------------------------------------------------------------------------------------------
// Calculs de métré à partir du plan (le plan doit être valide)

export interface RoomMetrics {
  id: string
  name: string
  roomId?: string
  areaM2: number
  perimeterM: number
  heightM: number
  volumeM3: number
  /** Surface des murs de la pièce, ouvertures comprises. */
  wallGrossM2: number
  /** Surface des ouvertures qui donnent sur la pièce. */
  openingsM2: number
  /** Surface de murs à enduire, peindre ou carreler : brute moins les ouvertures. */
  wallNetM2: number
  /** Côtés de la pièce qui ne sont pas (assez) couverts par un mur : le plan est incomplet. */
  openEdges: number
}

export interface PlanMetrics {
  rooms: RoomMetrics[]
  totals: { areaM2: number; volumeM3: number; wallNetM2: number; openingsM2: number }
  walls: { exteriorLengthM: number; interiorLengthM: number }
  openings: { doors: number; windows: number; others: number }
}

const m2 = (mm2: number): number => round3(mm2 / 1_000_000)

/** Calcule surfaces, périmètres et surfaces de murs nettes des ouvertures. À n'appeler que sur un plan valide. */
export function computeMetrics(doc: PlanDocument): PlanMetrics {
  const roomsOut: RoomMetrics[] = []
  for (const room of doc.rooms) {
    const pts = room.points
    const n = pts.length
    let perimeter = 0
    let openingsMm2 = 0
    let openEdges = 0

    for (let i = 0; i < n; i++) {
      const p = pts[i]
      const q = pts[(i + 1) % n]
      const dx = q[0] - p[0]
      const dy = q[1] - p[1]
      const len = Math.sqrt(dx * dx + dy * dy)
      perimeter += len
      const covered: Array<[number, number]> = []

      for (const w of doc.walls) {
        const wx = w.b[0] - w.a[0]
        const wy = w.b[1] - w.a[1]
        if (cross(dx, dy, wx, wy) !== 0) continue
        const wl = Math.sqrt(wx * wx + wy * wy)
        const d = Math.abs(cross(wx, wy, p[0] - w.a[0], p[1] - w.a[1])) / wl
        if (d > w.thickness / 2 + ADJACENT_TOLERANCE) continue
        const tA = ((w.a[0] - p[0]) * dx + (w.a[1] - p[1]) * dy) / len
        const tB = ((w.b[0] - p[0]) * dx + (w.b[1] - p[1]) * dy) / len
        const lo = Math.max(0, Math.min(tA, tB))
        const hi = Math.min(len, Math.max(tA, tB))
        if (hi - lo <= MIN_OVERLAP) continue
        covered.push([lo, hi])

        const dir = wx * dx + wy * dy > 0 ? 1 : -1
        for (const o of doc.openings) {
          if (o.wallId !== w.id) continue
          const t1 = tA + dir * o.offset
          const t2 = tA + dir * (o.offset + o.width)
          const a = Math.max(Math.min(t1, t2), lo)
          const b = Math.min(Math.max(t1, t2), hi)
          if (b - a <= 0) continue
          const effective = Math.max(0, Math.min(o.sill + o.height, room.height) - o.sill)
          openingsMm2 += (b - a) * effective
        }
      }

      covered.sort((x, y) => x[0] - y[0])
      let union = 0
      let curLo = 0
      let curHi = -1
      let started = false
      for (const [lo, hi] of covered) {
        if (!started) { curLo = lo; curHi = hi; started = true } else if (lo <= curHi) curHi = Math.max(curHi, hi)
        else { union += curHi - curLo; curLo = lo; curHi = hi }
      }
      if (started) union += curHi - curLo
      if (union < len - COVER_TOLERANCE) openEdges++
    }

    const areaMm2 = area2(pts) / 2
    const grossMm2 = perimeter * room.height
    roomsOut.push({
      id: room.id,
      name: room.name,
      ...(room.roomId !== undefined ? { roomId: room.roomId } : {}),
      areaM2: m2(areaMm2),
      perimeterM: round3(roundInt(perimeter) / 1000),
      heightM: round3(room.height / 1000),
      volumeM3: round3((areaMm2 * room.height) / 1_000_000_000),
      wallGrossM2: m2(grossMm2),
      openingsM2: m2(openingsMm2),
      wallNetM2: m2(grossMm2 - openingsMm2),
      openEdges,
    })
  }

  let exterior = 0
  let interior = 0
  for (const w of doc.walls) {
    if (w.kind === 'exterior') exterior += wallLength(w)
    else interior += wallLength(w)
  }
  const count = (kind: OpeningKind) => doc.openings.filter((o) => o.kind === kind).length
  const sum = (pick: (r: RoomMetrics) => number) => round3(roomsOut.reduce((s, r) => s + pick(r), 0))

  return {
    rooms: roomsOut,
    totals: { areaM2: sum((r) => r.areaM2), volumeM3: sum((r) => r.volumeM3), wallNetM2: sum((r) => r.wallNetM2), openingsM2: sum((r) => r.openingsM2) },
    walls: { exteriorLengthM: round3(roundInt(exterior) / 1000), interiorLengthM: round3(roundInt(interior) / 1000) },
    openings: { doors: count('door'), windows: count('window'), others: count('other') },
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Plan de départ généré à partir des pièces du niveau

export interface SourceRoom { id: string; name: string; length: number; width: number; height: number }

/** Écart entre deux pièces voisines : l'épaisseur d'un mur, que les deux pièces PARTAGENT (un seul mur, compté une fois). */
export const AUTO_GAP = 200

interface Sized<T> { r: T; w: number; h: number }
export interface Packed<T> { r: T; x: number; y: number; w: number; h: number }

/** Une disposition candidate et son score de rangement (plus petit = mieux). */
export interface PackCandidate<T> { placed: Array<Packed<T>>; score: number }

/**
 * Range des rectangles en rangées (FFDH : les plus hautes d'abord, chaque pièce dans la première rangée où elle tient),
 * pour plusieurs largeurs de rangée possibles, et garde la disposition qui laisse le MOINS de vide dans son rectangle
 * englobant, avec une préférence pour une proportion proche de 1,4. Résultat déterministe, sans chevauchement, avec
 * l'écart AUTO_GAP entre pièces voisines. Les pièces sont rendues dans leur ordre d'entrée.
 */
function packRooms<T>(sizes: ReadonlyArray<Sized<T>>): Array<Packed<T>> {
  const all = packRoomsCandidates(sizes)
  let best = all[0]
  for (const c of all) if (c.score < best.score) best = c
  return best.placed
}

/** Toutes les dispositions « en rangées » essayées (une par largeur de rangée), dans l'ordre d'essai. Même calcul que packRooms. */
export function packRoomsCandidates<T>(sizes: ReadonlyArray<Sized<T>>): Array<PackCandidate<T>> {
  const order = sizes.map((z, i) => ({ ...z, i })).sort((a, b) => b.h - a.h || b.w - a.w || a.i - b.i)
  const widest = Math.max(...sizes.map((z) => z.w))
  const total = sizes.reduce((sum, z) => sum + z.w + AUTO_GAP, 0)
  const candidates = new Set<number>([widest])
  for (let k = 0; k <= 24; k++) candidates.add(Math.round(widest + ((total - widest) * k) / 24))
  const area = sizes.reduce((sum, z) => sum + z.w * z.h, 0)
  candidates.add(Math.round(Math.sqrt(area) * 1.4))

  const out: Array<PackCandidate<T>> = []
  for (const limit of [...candidates].filter((c) => c >= widest).sort((a, b) => a - b)) {
    const shelves: Array<{ y: number; h: number; x: number }> = []
    const placed: Array<Packed<T> & { i: number }> = []
    for (const z of order) {
      let shelf = shelves.find((s) => s.x + z.w <= limit)
      if (!shelf) {
        const last = shelves[shelves.length - 1]
        shelf = { y: last ? last.y + last.h + AUTO_GAP : 0, h: z.h, x: 0 }
        shelves.push(shelf)
      }
      placed.push({ r: z.r, x: shelf.x, y: shelf.y, w: z.w, h: z.h, i: z.i })
      shelf.x += z.w + AUTO_GAP
    }
    const width = Math.max(...placed.map((p) => p.x + p.w))
    const height = Math.max(...placed.map((p) => p.y + p.h))
    // Vide laissé dans le rectangle englobant, majoré quand la proportion s'éloigne de 1,4 : un plan en longueur démesurée est
    // moins lisible qu'un plan un peu plus vide mais compact.
    const aspect = Math.abs(Math.log(width / height / 1.4))
    const score = width * height - area + aspect * area * 0.25
    out.push({ placed: [...placed].sort((a, b) => a.i - b.i).map(({ r, x, y, w, h }) => ({ r, x, y, w, h })), score })
  }
  return out
}

const normalizeName = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’]/g, ' ')

/** 0 : jour (séjour, cuisine…), 1 : circulation (couloir…), 2 : nuit (chambres, sanitaires). Sert seulement à ranger ensemble ce qui va ensemble. */
export function zoneOf(name: string): number {
  const n = normalizeName(name)
  if (/(couloir|degagement|circulation|palier|\bdgt\b)/.test(n)) return 1
  if (/(chambre|bedroom|suite|dortoir|\bchbre\b|salle de bain|salle d eau|\bsdb\b|douche|\bwc\b|toilette|sanitaire)/.test(n)) return 2
  return 0
}

const MIN_ROOM_SIDE = 1000
const MAX_RATIO = 2.2

interface Box { x: number; y: number; w: number; h: number }

/** Découpe `box` en rectangles d'aire proportionnelle aux poids (déjà triés par ordre décroissant) : treemap « squarified ». */
function squarify(weights: readonly number[], box: Box): Box[] {
  const total = weights.reduce((sum, w) => sum + w, 0)
  const areas = weights.map((w) => (w / total) * box.w * box.h)
  const out: Box[] = new Array(weights.length)
  let rest = { ...box }
  let row: number[] = []
  const worst = (idx: number[], side: number): number => {
    const sum = idx.reduce((t, i) => t + areas[i], 0)
    const max = Math.max(...idx.map((i) => areas[i]))
    const min = Math.min(...idx.map((i) => areas[i]))
    return Math.max((side * side * max) / (sum * sum), (sum * sum) / (side * side * min))
  }
  const flush = () => {
    if (row.length === 0) return
    const sum = row.reduce((t, i) => t + areas[i], 0)
    if (rest.w >= rest.h) {
      const strip = sum / rest.h // bande verticale à gauche
      let y = rest.y
      for (const i of row) { const h = areas[i] / strip; out[i] = { x: rest.x, y, w: strip, h }; y += h }
      rest = { x: rest.x + strip, y: rest.y, w: rest.w - strip, h: rest.h }
    } else {
      const strip = sum / rest.w // bande horizontale en haut
      let x = rest.x
      for (const i of row) { const w = areas[i] / strip; out[i] = { x, y: rest.y, w, h: strip }; x += w }
      rest = { x: rest.x, y: rest.y + strip, w: rest.w, h: rest.h - strip }
    }
    row = []
  }
  for (let i = 0; i < weights.length; i++) {
    const side = Math.min(rest.w, rest.h)
    if (row.length === 0 || worst([...row, i], side) <= worst(row, side)) row.push(i)
    else { flush(); row.push(i) }
  }
  flush()
  return out
}

/**
 * Rangement « plan de maison » : un rectangle découpé en pièces SANS vide, jour d'un côté et nuit de l'autre, murs alignés.
 * La surface de chaque pièce est CONSERVÉE (au millimètre près) ; ses dimensions sont AJUSTÉES pour que les murs s'alignent.
 * C'est le prix d'un plan net : l'appelant en informe l'utilisateur. Chaque pièce occupe une case qui comprend la moitié des
 * murs voisins : l'aire de la case est recalculée à chaque tour pour que l'aire INTÉRIEURE reste celle saisie.
 * Retourne null si aucune disposition n'a des pièces de proportions acceptables (le plan retombe sur les dimensions exactes).
 */
function packCompact(rooms: ReadonlyArray<{ r: SourceRoom; area: number }>): Array<Packed<SourceRoom>> | null {
  const all = packCompactCandidates(rooms)
  let best: (typeof all)[number] | null = null
  for (const c of all) if (best === null || c.score < best.score) best = c
  if (best === null || best.score >= 50) return null
  return best.placed
}

/** Proportions d'ensemble essayées (largeur / hauteur du rectangle) : chacune donne une disposition candidate. */
export const COMPACT_ASPECTS = [1, 1.15, 1.3, 1.5, 1.7] as const

/** Toutes les dispositions compactes essayées, une par proportion, avec leur score (plus petit = mieux ; 50 et plus : refusée). */
export function packCompactCandidates(rooms: ReadonlyArray<{ r: SourceRoom; area: number }>): Array<PackCandidate<SourceRoom> & { aspect: number }> {
  const items = rooms.map((x, i) => ({ ...x, i, zone: zoneOf(x.r.name) === 0 ? 0 : 1 }))
  const day = items.filter((x) => x.zone === 0).sort((a, b) => b.area - a.area || a.i - b.i)
  const night = items.filter((x) => x.zone === 1).sort((a, b) => b.area - a.area || a.i - b.i)
  const groups = [day, night].filter((g) => g.length > 0)

  const out: Array<PackCandidate<SourceRoom> & { aspect: number }> = []
  for (const aspect of COMPACT_ASPECTS) {
    const inner = new Map(items.map((x) => [x.i, { w: Math.sqrt(x.area), d: Math.sqrt(x.area) }]))
    let tiles = new Map<number, Box>()
    for (let pass = 0; pass < 8; pass++) {
      const weight = (x: (typeof items)[number]) => x.area + AUTO_GAP * (inner.get(x.i)!.w + inner.get(x.i)!.d) + AUTO_GAP * AUTO_GAP
      const total = items.reduce((t, x) => t + weight(x), 0)
      const width = Math.sqrt(total * aspect)
      const height = total / width
      // Jour d'un côté, nuit de l'autre : une seule coupure, le long du grand côté.
      tiles = new Map()
      let rest: Box = { x: 0, y: 0, w: width, h: height }
      groups.forEach((g, k) => {
        const share = g.reduce((t, x) => t + weight(x), 0)
        const last = k === groups.length - 1
        let box: Box
        if (rest.w >= rest.h) { const w = last ? rest.w : (share / (total - (k === 0 ? 0 : groups[0].reduce((t, x) => t + weight(x), 0)))) * rest.w; box = { x: rest.x, y: rest.y, w, h: rest.h }; rest = { ...rest, x: rest.x + w, w: rest.w - w } }
        else { const h = last ? rest.h : (share / (total - (k === 0 ? 0 : groups[0].reduce((t, x) => t + weight(x), 0)))) * rest.h; box = { x: rest.x, y: rest.y, w: rest.w, h }; rest = { ...rest, y: rest.y + h, h: rest.h - h } }
        const sorted = [...g].sort((a, b) => weight(b) - weight(a) || a.i - b.i)
        squarify(sorted.map(weight), box).forEach((b, idx) => tiles.set(sorted[idx].i, b))
      })
      for (const x of items) {
        const t = tiles.get(x.i)!
        inner.set(x.i, { w: Math.max(100, t.w - AUTO_GAP), d: Math.max(100, t.h - AUTO_GAP) })
      }
    }

    let score = 0
    const placed: Array<Packed<SourceRoom> & { i: number }> = []
    for (const x of items) {
      const t = tiles.get(x.i)!
      const w = roundInt(t.x + t.w - AUTO_GAP / 2) - roundInt(t.x + AUTO_GAP / 2)
      const h = roundInt(t.y + t.h - AUTO_GAP / 2) - roundInt(t.y + AUTO_GAP / 2)
      const ratio = Math.max(w / h, h / w)
      const minSide = Math.min(MIN_ROOM_SIDE, 0.55 * Math.sqrt(x.area))
      score += Math.log(ratio) ** 2 + (ratio > MAX_RATIO ? 8 * Math.log(ratio / MAX_RATIO) ** 2 : 0)
      if (Math.min(w, h) < minSide) score += 50
      placed.push({ r: x.r, x: roundInt(t.x + AUTO_GAP / 2), y: roundInt(t.y + AUTO_GAP / 2), w, h, i: x.i })
    }
    out.push({ aspect, score, placed: [...placed].sort((a, b) => a.i - b.i).map(({ r, x, y, w, h }) => ({ r, x, y, w, h })) })
  }
  return out
}

/**
 * Range les pièces au plus serré (plus grande dimension à l'horizontale), entoure chacune de murs et fusionne les murs communs.
 * Les ouvertures NE sont PAS placées : leur emplacement n'est pas connu, et l'application ne l'invente pas. Les pièces
 * aux dimensions invalides sont écartées. Le plan produit est toujours valide (validatePlan).
 */
export type AutoLayoutMode = 'compact' | 'exact'

export function autoPlanFromRooms(source: readonly SourceRoom[], mode: AutoLayoutMode = 'exact'): { doc: PlanDocument; skipped: string[]; adjusted: boolean } {
  const mm = (m: number) => roundInt(m * 1000)
  const usable = source.filter((r) => Number.isFinite(r.length) && Number.isFinite(r.width) && mm(r.length) >= 1000 && mm(r.width) >= 1000 && r.id !== '')
  const skipped = source.filter((r) => !usable.includes(r)).map((r) => r.name)
  if (usable.length === 0) return { doc: { walls: [], openings: [], rooms: [] }, skipped, adjusted: false }

  // La plus grande dimension à l'horizontale : des pièces de même orientation se rangent bien plus serré (le plan de départ
  // est un brouillon : seul l'ordre de grandeur des dimensions compte, et chaque pièce garde ses deux côtés).
  const sizes = usable.map((r) => {
    const a = mm(r.length)
    const b = mm(r.width)
    return { r, w: Math.max(a, b), h: Math.min(a, b) }
  })
  // Mode compact : rangées de même largeur, surfaces CONSERVÉES mais dimensions ajustées (voir packCompact). Moins de 3 pièces,
  // ou aucune disposition acceptable : dimensions exactes.
  const compact = mode === 'compact' && usable.length >= 3 ? packCompact(usable.map((r) => ({ r, area: mm(r.length) * mm(r.width) }))) : null
  const placed = compact ?? packRooms(sizes)
  return { doc: documentFromPlaced(placed), skipped, adjusted: compact !== null }
}

/** Murs, pièces et liens à partir de pièces placées (intérieur de chaque pièce en millimètres). */
export function documentFromPlaced(placed: ReadonlyArray<Packed<SourceRoom>>): PlanDocument {
  const mm = (m: number) => roundInt(m * 1000)

  // Chaque pièce est entourée de quatre murs dont l'axe passe à mi-épaisseur de sa face intérieure.
  const half = AUTO_GAP / 2
  type Interval = [number, number]
  const lines = new Map<string, { horizontal: boolean; at: number; intervals: Interval[] }>()
  const addInterval = (horizontal: boolean, at: number, from: number, to: number) => {
    const key = `${horizontal ? 'h' : 'v'}${at}`
    const entry = lines.get(key) ?? { horizontal, at, intervals: [] }
    entry.intervals.push([from, to])
    lines.set(key, entry)
  }
  for (const p of placed) {
    const x0 = p.x - half, x1 = p.x + p.w + half, y0 = p.y - half, y1 = p.y + p.h + half
    addInterval(true, y0, x0, x1)
    addInterval(true, y1, x0, x1)
    addInterval(false, x0, y0, y1)
    addInterval(false, x1, y0, y1)
  }

  const walls: PlanWall[] = []
  const sorted = [...lines.values()].sort((a, b) => (a.horizontal === b.horizontal ? a.at - b.at : a.horizontal ? -1 : 1))
  for (const line of sorted) {
    const cuts = [...new Set(line.intervals.flat())].sort((a, b) => a - b)
    let segments: Array<{ from: number; to: number; count: number }> = []
    for (let i = 0; i + 1 < cuts.length; i++) {
      const count = line.intervals.filter(([f, t]) => f <= cuts[i] && cuts[i + 1] <= t).length
      if (count > 0) segments.push({ from: cuts[i], to: cuts[i + 1], count: Math.min(count, 2) })
    }
    // Les tronçons trop courts pour être un mur sont absorbés par leur voisin.
    for (let i = 0; i < segments.length; i++) {
      if (segments[i].to - segments[i].from < LIMITS.minWall && segments.length > 1) {
        const into = i > 0 && segments[i - 1].to === segments[i].from ? i - 1 : i + 1
        if (segments[into]) {
          segments[into] = { from: Math.min(segments[into].from, segments[i].from), to: Math.max(segments[into].to, segments[i].to), count: segments[into].count }
          segments.splice(i, 1)
          i = -1
        }
      }
    }
    // Tronçons contigus de même type : un seul mur.
    const merged: typeof segments = []
    for (const s of segments) {
      const last = merged[merged.length - 1]
      if (last && last.to === s.from && last.count === s.count) last.to = s.to
      else merged.push({ ...s })
    }
    segments = merged
    for (const s of segments) {
      const kind: WallKind = s.count >= 2 ? 'interior' : 'exterior'
      walls.push({
        id: `w${walls.length + 1}`,
        a: line.horizontal ? [s.from, line.at] : [line.at, s.from],
        b: line.horizontal ? [s.to, line.at] : [line.at, s.to],
        // L'axe est à mi-écart de chaque face de pièce : l'épaisseur vaut l'écart, pour que les faces coïncident avec les pièces.
        thickness: AUTO_GAP,
        kind,
      })
    }
  }

  const rooms: PlanRoom[] = placed.map((p, i) => ({
    id: `r${i + 1}`,
    name: p.r.name.trim() === '' ? `Pièce ${i + 1}` : [...p.r.name].slice(0, LIMITS.maxNameLength).join(''),
    points: [[p.x, p.y], [p.x + p.w, p.y], [p.x + p.w, p.y + p.h], [p.x, p.y + p.h]],
    height: Math.min(LIMITS.maxRoomHeight, Math.max(LIMITS.minRoomHeight, mm(p.r.height) || DEFAULT_ROOM_HEIGHT)),
    ...(UUID.test(p.r.id) ? { roomId: p.r.id } : {}),
  }))

  return { walls, openings: [], rooms }
}