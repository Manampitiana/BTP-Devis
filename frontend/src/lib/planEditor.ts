/**
 * Éditeur de plan : état, actions et outils géométriques, en logique PURE (aucune dépendance à React ni au DOM), donc
 * vérifiable sans navigateur (verification/check19.ts). L'interface (features/plan) ne fait que relayer les gestes.
 *
 * Principes :
 *  - le plan est immuable : chaque action produit un nouveau document ; annuler et rétablir sont des piles de documents ;
 *  - un glissement (déplacer un mur…) modifie le plan en direct mais n'ajoute qu'UNE entrée à l'historique, à la fin ;
 *  - l'état en cours n'est jamais « corrigé » en silence : validatePlan (lib/plan.ts) est la seule règle, l'interface affiche
 *    ses erreurs et empêche d'enregistrer un plan invalide ; le serveur refait le même contrôle.
 */
import {
  DEFAULT_ROOM_HEIGHT,
  DEFAULT_THICKNESS,
  LIMITS,
  dist,
  wallLength,
  type OpeningKind,
  type PlanDocument,
  type PlanOpening,
  type PlanRoom,
  type PlanWall,
  type Pt,
  type WallKind,
} from './plan'

export type Tool = 'select' | 'wall' | 'room' | 'door' | 'window' | 'delete'
export type Selection = { kind: 'wall' | 'opening' | 'room'; id: string } | null

export interface EditorState {
  doc: PlanDocument
  /** Dernier état enregistré (ou état de départ) : le plan est « modifié » s'il en diffère. */
  saved: PlanDocument
  past: PlanDocument[]
  future: PlanDocument[]
  /** Plan au début d'un glissement en cours. */
  dragBase: PlanDocument | null
  selection: Selection
  tool: Tool
  /** Message d'une action refusée (ex. pas de place pour une ouverture). */
  notice: string | null
  /** Contrainte orthogonale (mur horizontal ou vertical) pendant le tracé. */
  ortho: boolean
  /** Pas de la grille d'aimantation, en millimètres. */
  grid: number
}

export type EditorAction =
  | { type: 'load'; doc: PlanDocument }
  | { type: 'markSaved'; doc: PlanDocument }
  | { type: 'setTool'; tool: Tool }
  | { type: 'select'; selection: Selection }
  | { type: 'toggleOrtho' }
  | { type: 'setGrid'; grid: number }
  | { type: 'addWall'; a: Pt; b: Pt; kind?: WallKind }
  | { type: 'addOpening'; wallId: string; center: number; kind: OpeningKind }
  | { type: 'addRoom'; points: Pt[]; name?: string; height?: number; roomId?: string }
  | { type: 'updateWall'; id: string; patch: Partial<Pick<PlanWall, 'a' | 'b' | 'thickness' | 'kind'>> }
  | { type: 'updateOpening'; id: string; patch: Partial<Omit<PlanOpening, 'id' | 'wallId'>> }
  | { type: 'updateRoom'; id: string; patch: Partial<Pick<PlanRoom, 'name' | 'height' | 'points' | 'roomId'>> & { roomId?: string | undefined } }
  | { type: 'delete'; selection: Selection }
  | { type: 'dragStart' }
  | { type: 'dragMove'; doc: PlanDocument }
  | { type: 'dragEnd' }
  | { type: 'replace'; doc: PlanDocument; keepSelection?: boolean }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'clearNotice' }

export const HISTORY_LIMIT = 100
export const GRID_CHOICES = [50, 100, 250, 500] as const

const same = (a: PlanDocument, b: PlanDocument): boolean => a === b || JSON.stringify(a) === JSON.stringify(b)
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T

export function initialState(doc: PlanDocument): EditorState {
  return { doc, saved: doc, past: [], future: [], dragBase: null, selection: null, tool: 'select', notice: null, ortho: true, grid: 100 }
}

export const isDirty = (s: EditorState): boolean => !same(s.doc, s.saved)

/** Plus petit identifiant libre de la forme préfixe + numéro. */
export function nextId(prefix: string, used: readonly string[]): string {
  const set = new Set(used)
  let n = 1
  while (set.has(`${prefix}${n}`)) n++
  return `${prefix}${n}`
}

/** Nouvel état avec un nouveau document : une entrée d'historique, le « rétablir » est vidé. */
function commit(s: EditorState, doc: PlanDocument, patch: Partial<EditorState> = {}): EditorState {
  if (same(doc, s.doc)) return { ...s, ...patch }
  return { ...s, doc, past: [...s.past, s.doc].slice(-HISTORY_LIMIT), future: [], notice: null, ...patch }
}

const refused = (s: EditorState, message: string): EditorState => ({ ...s, notice: message })

export function editorReducer(s: EditorState, a: EditorAction): EditorState {
  switch (a.type) {
    case 'load':
      return initialState(a.doc)
    case 'markSaved':
      return { ...s, saved: a.doc }
    case 'setTool':
      return { ...s, tool: a.tool, selection: a.tool === 'select' ? s.selection : null, notice: null }
    case 'select':
      return { ...s, selection: a.selection }
    case 'toggleOrtho':
      return { ...s, ortho: !s.ortho }
    case 'setGrid':
      return { ...s, grid: a.grid }
    case 'clearNotice':
      return { ...s, notice: null }

    case 'addWall': {
      if (dist(a.a, a.b) < LIMITS.minWall) return refused(s, `Mur trop court (${LIMITS.minWall} mm au moins).`)
      const kind = a.kind ?? 'interior'
      const wall: PlanWall = { id: nextId('w', s.doc.walls.map((w) => w.id)), a: a.a, b: a.b, thickness: DEFAULT_THICKNESS[kind], kind }
      return commit(s, { ...s.doc, walls: [...s.doc.walls, wall] }, { selection: { kind: 'wall', id: wall.id } })
    }

    case 'addOpening': {
      const wall = s.doc.walls.find((w) => w.id === a.wallId)
      if (!wall) return refused(s, 'Mur introuvable.')
      const placed = placeOpening(s.doc, wall, a.center, a.kind)
      if ('error' in placed) return refused(s, placed.error)
      return commit(s, { ...s.doc, openings: [...s.doc.openings, placed.opening] }, { selection: { kind: 'opening', id: placed.opening.id } })
    }

    case 'addRoom': {
      const id = nextId('r', s.doc.rooms.map((r) => r.id))
      const room: PlanRoom = {
        id,
        name: a.name?.trim() ? a.name : `Pièce ${s.doc.rooms.length + 1}`,
        points: a.points.map((p): Pt => [p[0], p[1]]),
        height: a.height ?? DEFAULT_ROOM_HEIGHT,
        ...(a.roomId ? { roomId: a.roomId } : {}),
      }
      return commit(s, { ...s.doc, rooms: [...s.doc.rooms, room] }, { selection: { kind: 'room', id } })
    }

    case 'updateWall':
      return commit(s, { ...s.doc, walls: s.doc.walls.map((w) => (w.id === a.id ? { ...w, ...a.patch } : w)) })
    case 'updateOpening':
      return commit(s, { ...s.doc, openings: s.doc.openings.map((o) => (o.id === a.id ? { ...o, ...a.patch } : o)) })
    case 'updateRoom':
      return commit(s, {
        ...s.doc,
        rooms: s.doc.rooms.map((r) => {
          if (r.id !== a.id) return r
          const next = { ...r, ...a.patch }
          if (a.patch.roomId === undefined && 'roomId' in a.patch) delete next.roomId
          return next
        }),
      })

    case 'delete': {
      const sel = a.selection
      if (!sel) return s
      let doc = s.doc
      if (sel.kind === 'wall') doc = { ...doc, walls: doc.walls.filter((w) => w.id !== sel.id), openings: doc.openings.filter((o) => o.wallId !== sel.id) }
      if (sel.kind === 'opening') doc = { ...doc, openings: doc.openings.filter((o) => o.id !== sel.id) }
      if (sel.kind === 'room') doc = { ...doc, rooms: doc.rooms.filter((r) => r.id !== sel.id) }
      return commit(s, doc, { selection: null })
    }

    case 'replace':
      return commit(s, a.doc, { selection: a.keepSelection ? pruneSelection(s.selection, a.doc) : null })

    case 'dragStart':
      return { ...s, dragBase: s.doc }
    case 'dragMove':
      return s.dragBase ? { ...s, doc: a.doc } : s
    case 'dragEnd': {
      if (!s.dragBase) return s
      const base = s.dragBase
      if (same(base, s.doc)) return { ...s, dragBase: null }
      return { ...s, dragBase: null, past: [...s.past, base].slice(-HISTORY_LIMIT), future: [], notice: null }
    }

    case 'undo': {
      if (s.past.length === 0) return s
      const previous = s.past[s.past.length - 1]
      return { ...s, doc: previous, past: s.past.slice(0, -1), future: [s.doc, ...s.future].slice(0, HISTORY_LIMIT), selection: pruneSelection(s.selection, previous), notice: null }
    }
    case 'redo': {
      if (s.future.length === 0) return s
      const next = s.future[0]
      return { ...s, doc: next, past: [...s.past, s.doc].slice(-HISTORY_LIMIT), future: s.future.slice(1), selection: pruneSelection(s.selection, next), notice: null }
    }
  }
}

/** Une sélection qui ne désigne plus rien après un annuler / rétablir est abandonnée. */
function pruneSelection(sel: Selection, doc: PlanDocument): Selection {
  if (!sel) return null
  const exists = sel.kind === 'wall' ? doc.walls.some((w) => w.id === sel.id) : sel.kind === 'opening' ? doc.openings.some((o) => o.id === sel.id) : doc.rooms.some((r) => r.id === sel.id)
  return exists ? sel : null
}

// ---------------------------------------------------------------------------------------------------------------------
// Outils géométriques de l'interface

const roundInt = (n: number): number => Math.floor(n + 0.5)

/** Arrondit à la grille. */
export const snapToGrid = (p: Pt, grid: number): Pt => [roundInt(p[0] / grid) * grid, roundInt(p[1] / grid) * grid]

/**
 * Aimantation : d'abord aux extrémités de murs et sommets de pièces déjà dessinés (à `radius` mm près), sinon à la grille.
 * Renvoie aussi ce qui a servi, pour l'afficher.
 */
export function snapPoint(p: Pt, doc: PlanDocument, grid: number, radius: number): { point: Pt; snapped: 'point' | 'grid' } {
  let best: Pt | null = null
  let bestD = radius
  const consider = (q: Pt) => {
    const d = dist(p, q)
    if (d <= bestD) { bestD = d; best = q }
  }
  for (const w of doc.walls) { consider(w.a); consider(w.b) }
  for (const r of doc.rooms) for (const q of r.points) consider(q)
  if (best) return { point: [(best as Pt)[0], (best as Pt)[1]], snapped: 'point' }
  return { point: snapToGrid(p, grid), snapped: 'grid' }
}

/** Contrainte orthogonale : le point d'arrivée est ramené sur l'horizontale ou la verticale de `from`. */
export function constrainOrtho(from: Pt, to: Pt): Pt {
  return Math.abs(to[0] - from[0]) >= Math.abs(to[1] - from[1]) ? [to[0], from[1]] : [from[0], to[1]]
}

/** Projection d'un point sur un mur : distance le long du mur depuis a (mm, flottant) et distance au mur. */
export function projectOnWall(p: Pt, w: PlanWall): { along: number; distance: number } {
  const len = wallLength(w)
  const ux = (w.b[0] - w.a[0]) / len
  const uy = (w.b[1] - w.a[1]) / len
  const along = (p[0] - w.a[0]) * ux + (p[1] - w.a[1]) * uy
  const clamped = Math.min(len, Math.max(0, along))
  const cx = w.a[0] + ux * clamped
  const cy = w.a[1] + uy * clamped
  return { along, distance: Math.sqrt((p[0] - cx) * (p[0] - cx) + (p[1] - cy) * (p[1] - cy)) }
}

/** Mur le plus proche d'un point, à `maxDistance` mm au plus. */
export function nearestWall(p: Pt, doc: PlanDocument, maxDistance: number): { wall: PlanWall; along: number; distance: number } | null {
  let best: { wall: PlanWall; along: number; distance: number } | null = null
  for (const wall of doc.walls) {
    if (wallLength(wall) < LIMITS.minWall) continue
    const r = projectOnWall(p, wall)
    if (r.distance <= maxDistance && (best === null || r.distance < best.distance)) best = { wall, ...r }
  }
  return best
}

export const OPENING_DEFAULTS: Record<OpeningKind, { width: number; height: number; sill: number; label: string }> = {
  door: { width: 900, height: 2100, sill: 0, label: 'Porte' },
  window: { width: 1200, height: 1200, sill: 900, label: 'Fenêtre' },
  other: { width: 900, height: 900, sill: 0, label: 'Ouverture' },
}

/**
 * Pose une ouverture centrée à `center` mm du point a du mur, ramenée dans le mur. Refusée (avec la raison) s'il n'y a pas
 * de place ou si elle chevaucherait une autre ouverture : rien n'est décalé en silence.
 */
export function placeOpening(doc: PlanDocument, wall: PlanWall, center: number, kind: OpeningKind): { opening: PlanOpening } | { error: string } {
  const d = OPENING_DEFAULTS[kind]
  const len = wallLength(wall)
  if (d.width > len) return { error: `Mur trop court pour ${kind === 'door' ? 'une porte' : 'cette ouverture'} (${d.width} mm).` }
  const offset = Math.min(Math.floor(len - d.width), Math.max(0, roundInt(center - d.width / 2)))
  for (const o of doc.openings) {
    if (o.wallId === wall.id && offset < o.offset + o.width && o.offset < offset + d.width) return { error: 'Il n’y a pas de place ici : une autre ouverture occupe cet emplacement.' }
  }
  const id = nextId('o', doc.openings.map((o) => o.id))
  return { opening: { id, wallId: wall.id, offset, width: d.width, height: d.height, sill: d.sill, kind, label: d.label } }
}

/** Même mur, nouvelle longueur : le point a reste fixe, b se déplace le long de la direction du mur. */
export function withWallLength(w: PlanWall, lengthMm: number): Pt {
  const len = wallLength(w)
  const ux = (w.b[0] - w.a[0]) / len
  const uy = (w.b[1] - w.a[1]) / len
  return [roundInt(w.a[0] + ux * lengthMm), roundInt(w.a[1] + uy * lengthMm)]
}

/** Déplace tout un élément de (dx, dy), en entiers. Une ouverture suit son mur : elle ne se déplace pas seule. */
export function translateElement(doc: PlanDocument, sel: NonNullable<Selection>, dx: number, dy: number): PlanDocument {
  const move = (p: Pt): Pt => [p[0] + dx, p[1] + dy]
  if (sel.kind === 'wall') return { ...doc, walls: doc.walls.map((w) => (w.id === sel.id ? { ...w, a: move(w.a), b: move(w.b) } : w)) }
  if (sel.kind === 'room') return { ...doc, rooms: doc.rooms.map((r) => (r.id === sel.id ? { ...r, points: r.points.map(move) } : r)) }
  return doc
}

/** Un déplacement de sommet : mur (extrémité a ou b) ou pièce (indice du sommet). */
export function moveVertex(doc: PlanDocument, sel: { kind: 'wall' | 'room'; id: string }, index: number, to: Pt): PlanDocument {
  if (sel.kind === 'wall') return { ...doc, walls: doc.walls.map((w) => (w.id === sel.id ? { ...w, [index === 0 ? 'a' : 'b']: to } : w)) }
  return { ...doc, rooms: doc.rooms.map((r) => (r.id === sel.id ? { ...r, points: r.points.map((p, i): Pt => (i === index ? to : p)) } : r)) }
}

/** Déplace une ouverture le long de son mur (centre à `center` mm de a), bornée au mur ; null si elle chevaucherait une autre. */
export function slideOpening(doc: PlanDocument, id: string, center: number): PlanDocument | null {
  const o = doc.openings.find((x) => x.id === id)
  const wall = o && doc.walls.find((w) => w.id === o.wallId)
  if (!o || !wall) return null
  const offset = Math.min(Math.floor(wallLength(wall) - o.width), Math.max(0, roundInt(center - o.width / 2)))
  for (const other of doc.openings) {
    if (other.id !== id && other.wallId === o.wallId && offset < other.offset + other.width && other.offset < offset + o.width) return null
  }
  return { ...doc, openings: doc.openings.map((x) => (x.id === id ? { ...x, offset } : x)) }
}

/** Cotation : texte d'une longueur en mm, au centimètre près, en mètres. */
export const formatLength = (mm: number): string => `${new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(mm / 1000)} m`

/** Boîte englobante du plan (mm), ou null s'il est vide. */
export function planBounds(doc: PlanDocument): { minX: number; minY: number; maxX: number; maxY: number } | null {
  const xs: number[] = []
  const ys: number[] = []
  for (const w of doc.walls) { xs.push(w.a[0], w.b[0]); ys.push(w.a[1], w.b[1]) }
  for (const r of doc.rooms) for (const p of r.points) { xs.push(p[0]); ys.push(p[1]) }
  if (xs.length === 0) return null
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) }
}

export const cloneDoc = clone