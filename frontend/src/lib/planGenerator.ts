/**
 * Générateur de VARIANTES de plan (guide « BTP Devis Manager — générateur de plans 2D/3D », sections 4 à 7).
 *
 * Il ne remplace pas lib/plan.ts : il s'appuie sur ses rangements (packCompactCandidates, packRoomsCandidates) et sur sa
 * validation. Pour chaque disposition candidate, il :
 *   1. construit les murs (documentFromPlaced) ;
 *   2. relie les pièces par un graphe d'accès (Dijkstra depuis la pièce d'entrée) et POSE les portes sur des murs valides ;
 *   3. pose les fenêtres sur les murs extérieurs des pièces qui en ont besoin ;
 *   4. contrôle les contraintes dures (codes d'erreur du guide) : un candidat qui en viole une est « rejeté » ;
 *   5. calcule un score EXPLICABLE sur 100 (poids du guide, section 5) ;
 *   6. renvoie les meilleures variantes, avec leurs alertes et leurs hypothèses.
 *
 * Logique pure (ni React ni DOM), déterministe : mêmes entrées + même version du moteur = mêmes variantes.
 * Unité : millimètres entiers. Le nord est supposé EN HAUT du plan (hypothèse affichée à l'utilisateur).
 *
 * Ce que ce moteur N'EST PAS : un plan d'exécution. Les seuils du profil de règles sont indicatifs et doivent être validés
 * localement ; les murs porteurs, l'assainissement, l'électricité, la ventilation et la sécurité incendie ne sont pas
 * vérifiés (guide, encadré de la page 2).
 */
import {
  AUTO_GAP,
  documentFromPlaced,
  packCompactCandidates,
  packRoomsCandidates,
  validatePlan,
  wallLength,
  type Packed,
  type PlanDocument,
  type PlanOpening,
  type PlanWall,
  type SourceRoom,
} from './plan'

export const PLAN_ENGINE_VERSION = '1.0.0'

// ---------------------------------------------------------------------------------------------------------------------
// Catalogue des pièces et profil de règles (configurable : ne jamais figer des seuils légaux dans le moteur)

export type RoomKind = 'entry' | 'living' | 'kitchen' | 'bedroom' | 'bath' | 'wc' | 'laundry' | 'corridor' | 'stairs' | 'garage' | 'terrace' | 'office' | 'other'

export const ROOM_KIND_LABEL: Record<RoomKind, string> = {
  entry: 'entrée', living: 'séjour', kitchen: 'cuisine', bedroom: 'chambre', bath: 'salle d’eau', wc: 'WC', laundry: 'service', corridor: 'circulation',
  stairs: 'escalier', garage: 'garage', terrace: 'terrasse', office: 'bureau', other: 'pièce',
}

const normalize = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’]/g, ' ')

/** Déduit le type d'une pièce de son nom. Un nom inconnu donne « other » : jamais d'erreur, jamais de règle inventée. */
export function roomKindOf(name: string): RoomKind {
  const n = normalize(name)
  if (/(couloir|degagement|circulation|palier|\bdgt\b)/.test(n)) return 'corridor'
  if (/(escalier)/.test(n)) return 'stairs'
  if (/(\bwc\b|toilette)/.test(n)) return 'wc'
  if (/(salle de bain|salle d eau|\bsdb\b|\bsde\b|douche|sanitaire)/.test(n)) return 'bath'
  if (/(entree|vestibule|\bsas\b|\bhall\b)/.test(n)) return 'entry'
  if (/(cuisine|kitchen)/.test(n)) return 'kitchen'
  if (/(sejour|salon|living|salle a manger|\bsam\b|piece de vie)/.test(n)) return 'living'
  if (/(chambre|suite|dortoir|bedroom|\bchbre\b)/.test(n)) return 'bedroom'
  if (/(buanderie|cellier|lingerie|rangement|placard|dressing|debarras)/.test(n)) return 'laundry'
  if (/(garage|parking)/.test(n)) return 'garage'
  if (/(terrasse|veranda|balcon|loggia)/.test(n)) return 'terrace'
  if (/(bureau|etude)/.test(n)) return 'office'
  return 'other'
}

export type CriterionKey = 'circulation' | 'relations' | 'forms' | 'light' | 'privacy' | 'compactness' | 'structure' | 'facade'

export interface RuleProfile {
  name: string
  /** Largeurs de porte (mm). */
  doorWidth: number
  wetDoorWidth: number
  entryDoorWidth: number
  passageWidth: number
  /** Distance minimale d'une porte aux angles (mm), puis d'une fenêtre. */
  doorCornerMargin: number
  windowCornerMargin: number
  /** Plus petit côté et surface minimale par type de pièce. */
  minSide: Partial<Record<RoomKind, number>>
  minAreaM2: Partial<Record<RoomKind, number>>
  maxAspect: number
  corridorMinWidth: number
  /** Pièces qui exigent un jour naturel (fenêtre sur façade). */
  daylightRequired: readonly RoomKind[]
  /** Poids des critères souples (total 100). */
  weights: Record<CriterionKey, number>
}

export const DEFAULT_PROFILE: RuleProfile = {
  name: 'Profil par défaut (seuils indicatifs, à valider localement)',
  doorWidth: 900,
  wetDoorWidth: 800,
  entryDoorWidth: 900,
  passageWidth: 1200,
  doorCornerMargin: 150,
  windowCornerMargin: 300,
  minSide: { bedroom: 2400, living: 2700, kitchen: 1800, bath: 1200, wc: 800, corridor: 900, office: 2000, entry: 1200, other: 1200 },
  minAreaM2: { bedroom: 7, living: 12, kitchen: 4, bath: 2.5, wc: 1, office: 6 },
  maxAspect: 2.2,
  corridorMinWidth: 900,
  daylightRequired: ['living', 'kitchen', 'bedroom', 'office'],
  weights: { circulation: 20, relations: 20, forms: 15, light: 15, privacy: 10, compactness: 10, structure: 5, facade: 5 },
}

export const CRITERION_LABEL: Record<CriterionKey, string> = {
  circulation: 'Circulation courte et lisible',
  relations: 'Relations entre pièces',
  forms: 'Formes et dimensions utilisables',
  light: 'Lumière et ventilation potentielles',
  privacy: 'Intimité et séparation des zones',
  compactness: 'Compacité et efficacité de surface',
  structure: 'Simplicité structurelle et réseaux',
  facade: 'Qualité de façade',
}

// ---------------------------------------------------------------------------------------------------------------------
// Types publics

export type IssueSeverity = 'blocking' | 'warning' | 'info'

/** Codes du guide (section 7) et quelques codes propres au moteur. */
export type IssueCode =
  | 'ROOM_OUTSIDE_ENVELOPE' | 'ROOM_TOO_SMALL' | 'NO_ACCESS_PATH' | 'DOOR_NOT_ON_WALL' | 'OPENING_COLLISION' | 'WINDOW_MISSING'
  | 'CORRIDOR_TOO_NARROW' | 'STRUCTURE_REVIEW' | 'PLAN_INVALID' | 'ENTRY_NOT_PLACEABLE' | 'PRIVACY_PATH' | 'WET_ROOM_VENTILATION' | 'DIMENSIONS_ADJUSTED' | 'STAIRS_NOT_MODELED' | 'STAIRS_SHAFT' | 'AREAS_RESIZED'

export interface PlanIssue {
  code: IssueCode
  severity: IssueSeverity
  message: string
  /** Identifiant d'une pièce (r1…), d'un mur (w1…) ou d'une ouverture (o1…) du plan. */
  objectId?: string
}

export interface CriterionResult {
  key: CriterionKey
  label: string
  weight: number
  /** De 0 à weight. */
  points: number
  /** Une phrase qui dit pourquoi : le score doit rester explicable. */
  note: string
}

export interface PlanCandidate {
  id: string
  /** « Variante A », « Variante B »… dans l'ordre du classement. */
  label: string
  /** exact : dimensions saisies ; compact : surfaces gardées, côtés ajustés ; couloir : couloir central, surfaces gardées, côtés ajustés. */
  mode: 'compact' | 'exact' | 'couloir'
  doc: PlanDocument
  /** Note sur 100 ; 0 si le candidat est rejeté. */
  score: number
  criteria: CriterionResult[]
  issues: PlanIssue[]
  /** false : au moins une contrainte dure violée (alerte « blocking »). */
  valid: boolean
  /** Encombrement hors tout, murs compris, en mm. */
  outer: { width: number; depth: number }
  entryRoomId: string | null
  engine: string
}

export interface GenerateOptions {
  /** Emprise maximale disponible (mm), hors tout. Une variante qui en sort est rejetée (ROOM_OUTSIDE_ENVELOPE). */
  envelope?: { width: number; depth: number } | null
  /** Façade de l'entrée imposée (le nord est en haut du plan). */
  entrySide?: 'N' | 'E' | 'S' | 'W' | null
  profile?: RuleProfile
  /**
   * Dimensions saisies INTANGIBLES : seules les dispositions « dimensions exactes » sont proposées (aucune pièce n'est redimensionnée).
   * Faux par défaut ici (API historique) ; l'interface le met à vrai tant que l'utilisateur n'autorise pas l'ajustement.
   */
  keepDimensions?: boolean
  /**
   * Niveau d'étage : pas de porte d'entrée sur la façade (il n'y a pas de sol dehors). L'accès se fait par l'escalier, qui arrive dans
   * la circulation (palier) ; l'escalier lui-même n'est pas modélisé et l'alerte le dit.
   */
  upperLevel?: boolean
  /**
   * Avec une emprise : remplir EXACTEMENT cette emprise (hors tout) en agrandissant les surfaces des pièces de façon homogène. À réserver à un
   * étage dont l'emprise doit égaler celle du niveau du dessous ; la variante indique de combien les surfaces changent.
   */
  fillEnvelope?: boolean
  /** Module (mm) de la trame des fenêtres : les axes de fenêtres tombent sur des multiples de ce module (façade ordonnée). */
  windowModule?: number
  /** La cage d'escalier est dessinée (maison coordonnée) : l'alerte « escalier non modélisé » devient un rappel de dimensionnement. */
  stairsModeled?: boolean
  /** Axes de fenêtres à reprendre en priorité (celles du niveau du dessous) pour aligner les façades. */
  alignWith?: ReadonlyArray<{ horizontal: boolean; at: number; center: number }>
  /** Nombre maximal de variantes valides renvoyées (les rejetées sont ajoutées après). */
  maxValid?: number
  maxRejected?: number
}

export interface GenerationResult {
  candidates: PlanCandidate[]
  skipped: string[]
  /** Hypothèses retenues : à afficher, jamais présentées comme des mesures. */
  hypotheses: string[]
  /** Explications quand le programme ne tient pas (emprise trop petite, par exemple) : surfaces manquantes chiffrées. */
  diagnostics: string[]
  engine: string
}

// ---------------------------------------------------------------------------------------------------------------------
// Géométrie des dispositions

const HALF = AUTO_GAP / 2
type Rect = { x: number; y: number; w: number; h: number }
export type Box = { x0: number; y0: number; x1: number; y1: number }
export type Placed = Packed<SourceRoom>

const area = (r: Rect): number => r.w * r.h
const boxOverlap = (a: Box, b: Box): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1

function bounds(placed: readonly Placed[]): { w: number; h: number } {
  return { w: Math.max(...placed.map((p) => p.x + p.w)), h: Math.max(...placed.map((p) => p.y + p.h)) }
}

/** Les 8 symétries d'un rectangle : identité, miroirs, demi-tour et leurs versions transposées (échange des axes). */
function transforms(placed: readonly Placed[]): Placed[][] {
  const { w: W, h: H } = bounds(placed)
  return transformsIn(placed, W, H)
}

/**
 * Mêmes symétries dans un cadre imposé W × H (le bloc principal du bâtiment) : des éléments hors du cadre, comme un balcon, restent
 * à l'extérieur au lieu de décaler le bloc. Deux niveaux transformés avec le même cadre restent alignés l'un sur l'autre.
 */
export function transformsIn(placed: readonly Placed[], W: number, H: number): Placed[][] {
  const id = (p: Placed): Placed => p
  const fx = (p: Placed): Placed => ({ ...p, x: W - (p.x + p.w) })
  const fy = (p: Placed): Placed => ({ ...p, y: H - (p.y + p.h) })
  const fxy = (p: Placed): Placed => fy(fx(p))
  const tr = (p: Placed): Placed => ({ ...p, x: p.y, y: p.x, w: p.h, h: p.w })
  const fns = [id, fx, fy, fxy]
  const out: Placed[][] = fns.map((f) => placed.map(f))
  const t = placed.map(tr)
  const TW = H, TH = W
  const tfx = (p: Placed): Placed => ({ ...p, x: TW - (p.x + p.w) })
  const tfy = (p: Placed): Placed => ({ ...p, y: TH - (p.y + p.h) })
  out.push(t, t.map(tfx), t.map(tfy), t.map((p) => tfy(tfx(p))))
  return out
}

interface RoomInfo {
  index: number
  /** Identifiant dans le document : documentFromPlaced numérote les pièces r1, r2… dans l'ordre. */
  id: string
  src: SourceRoom
  kind: RoomKind
  rect: Rect
}

interface Edge {
  a: number
  b: number
  horizontal: boolean
  /** Position de l'axe du mur commun (coordonnée y si horizontal, x sinon) et intervalle commun le long du mur. */
  at: number
  lo: number
  hi: number
}

/** Paires de pièces séparées par UN mur commun (écart exact AUTO_GAP) et longueur commune. */
function adjacency(rooms: readonly RoomInfo[]): Edge[] {
  const edges: Edge[] = []
  for (let i = 0; i < rooms.length; i++) {
    for (let j = i + 1; j < rooms.length; j++) {
      const A = rooms[i].rect
      const B = rooms[j].rect
      const yLo = Math.max(A.y, B.y)
      const yHi = Math.min(A.y + A.h, B.y + B.h)
      const xLo = Math.max(A.x, B.x)
      const xHi = Math.min(A.x + A.w, B.x + B.w)
      if (yHi > yLo) {
        if (A.x + A.w + AUTO_GAP === B.x) edges.push({ a: i, b: j, horizontal: false, at: A.x + A.w + HALF, lo: yLo, hi: yHi })
        else if (B.x + B.w + AUTO_GAP === A.x) edges.push({ a: i, b: j, horizontal: false, at: B.x + B.w + HALF, lo: yLo, hi: yHi })
      }
      if (xHi > xLo) {
        if (A.y + A.h + AUTO_GAP === B.y) edges.push({ a: i, b: j, horizontal: true, at: A.y + A.h + HALF, lo: xLo, hi: xHi })
        else if (B.y + B.h + AUTO_GAP === A.y) edges.push({ a: i, b: j, horizontal: true, at: B.y + B.h + HALF, lo: xLo, hi: xHi })
      }
    }
  }
  return edges
}

interface Run { wall: PlanWall; horizontal: boolean; at: number; lo: number; hi: number }

/** Tronçons de murs posés sur la droite (horizontale à y = at, ou verticale à x = at), restreints à [from, to]. */
function wallRuns(doc: PlanDocument, horizontal: boolean, at: number, from: number, to: number, kind: PlanWall['kind']): Run[] {
  const out: Run[] = []
  for (const w of doc.walls) {
    if (w.kind !== kind) continue
    const h = w.a[1] === w.b[1]
    if (h !== horizontal) continue
    if ((horizontal ? w.a[1] : w.a[0]) !== at) continue
    const c0 = horizontal ? Math.min(w.a[0], w.b[0]) : Math.min(w.a[1], w.b[1])
    const c1 = horizontal ? Math.max(w.a[0], w.b[0]) : Math.max(w.a[1], w.b[1])
    const lo = Math.max(c0, from)
    const hi = Math.min(c1, to)
    if (hi > lo) out.push({ wall: w, horizontal, at, lo, hi })
  }
  return out
}

/** Les quatre côtés d'une pièce : axe du mur voisin et intervalle. */
function sides(r: Rect): Array<{ side: 'N' | 'S' | 'W' | 'E'; horizontal: boolean; at: number; from: number; to: number }> {
  return [
    { side: 'N', horizontal: true, at: r.y - HALF, from: r.x, to: r.x + r.w },
    { side: 'S', horizontal: true, at: r.y + r.h + HALF, from: r.x, to: r.x + r.w },
    { side: 'W', horizontal: false, at: r.x - HALF, from: r.y, to: r.y + r.h },
    { side: 'E', horizontal: false, at: r.x + r.w + HALF, from: r.y, to: r.y + r.h },
  ]
}

// ---------------------------------------------------------------------------------------------------------------------
// Pose des ouvertures

/** Distance le long du mur (depuis son point a) du bord de l'intervalle [lo, hi] exprimé en coordonnée absolue. */
function offsetOf(w: PlanWall, horizontal: boolean, lo: number, width: number): number {
  const a0 = horizontal ? w.a[0] : w.a[1]
  const forward = horizontal ? w.a[0] < w.b[0] : w.a[1] < w.b[1]
  return forward ? lo - a0 : a0 - (lo + width)
}

/** Rectangle balayé par le vantail d'une porte (côté de la normale gauche du mur, comme le dessine PlanCanvas). */
export function swingBox(w: PlanWall, o: PlanOpening): Box {
  const len = wallLength(w)
  const ux = (w.b[0] - w.a[0]) / len
  const uy = (w.b[1] - w.a[1]) / len
  const nx = uy
  const ny = -ux
  const p0 = [w.a[0] + ux * o.offset, w.a[1] + uy * o.offset]
  const p1 = [w.a[0] + ux * (o.offset + o.width), w.a[1] + uy * (o.offset + o.width)]
  const xs = [p0[0], p1[0], p0[0] + nx * o.width, p1[0] + nx * o.width]
  const ys = [p0[1], p1[1], p0[1] + ny * o.width, p1[1] + ny * o.width]
  return { x0: Math.round(Math.min(...xs)), y0: Math.round(Math.min(...ys)), x1: Math.round(Math.max(...xs)), y1: Math.round(Math.max(...ys)) }
}

/** Le vantail reste dans la pièce (au mur près : l'axe du mur est à HALF de la face). */
const swingInside = (b: Box, r: Rect): boolean => b.x0 >= r.x - HALF && b.x1 <= r.x + r.w + HALF && b.y0 >= r.y - HALF && b.y1 <= r.y + r.h + HALF

/** Inverse le sens d'un mur (a ↔ b) et recalcule la position de ses ouvertures : le dessin ne change pas, seul le côté du vantail change. */
function flipWall(doc: PlanDocument, wallId: string): PlanDocument {
  const w = doc.walls.find((x) => x.id === wallId)
  if (!w) return doc
  const len = wallLength(w)
  return {
    ...doc,
    walls: doc.walls.map((x) => (x.id === wallId ? { ...x, a: x.b, b: x.a } : x)),
    openings: doc.openings.map((o) => (o.wallId === wallId ? { ...o, offset: Math.round(len - o.offset - o.width) } : o)),
  }
}

interface Builder {
  doc: PlanDocument
  issues: PlanIssue[]
  swings: Array<{ box: Box; openingId: string }>
  nextOpening: number
}

const intervalFree = (doc: PlanDocument, wallId: string, offset: number, width: number, gap = 200): boolean =>
  !doc.openings.some((o) => o.wallId === wallId && offset < o.offset + o.width + gap && o.offset < offset + width + gap)

/** Marge réellement utilisée : celle du profil, réduite (50 mm au moins) quand le tronçon est court, par exemple devant un WC. */
const marginFor = (lo: number, hi: number, width: number, margin: number): number => Math.max(50, Math.min(margin, Math.floor((hi - lo - width) / 2)))

/** Centres à essayer le long d'un tronçon : le milieu d'abord, puis des décalages réguliers de part et d'autre, puis les deux bouts. */
function centersFor(lo: number, hi: number, width: number, margin: number, preferred: readonly number[] = [], module = 0): number[] {
  const m = marginFor(lo, hi, width, margin)
  const first = lo + m + width / 2
  const last = hi - m - width / 2
  if (last < first) return []
  const mid = Math.round((lo + hi) / 2)
  const step = width + 300
  // Axes imposés (alignés sur le niveau du dessous), puis points de la trame, les plus proches du milieu d'abord.
  const list: number[] = preferred.filter((c) => c >= first && c <= last).sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid))
  if (module > 0) {
    const grid: number[] = []
    for (let c = Math.ceil(first / module) * module; c <= last; c += module) grid.push(c)
    list.push(...grid.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid)))
  }
  list.push(mid)
  for (let k = 1; k <= 6; k++) list.push(mid - k * step, mid + k * step)
  list.push(Math.round(first), Math.round(last))
  const seen = new Set<number>()
  return list.map((c) => Math.round(Math.min(last, Math.max(first, c)))).filter((c) => (seen.has(c) ? false : (seen.add(c), true)))
}

interface DoorRequest {
  run: Run
  width: number
  /** Pièce dans laquelle la porte s'ouvre de préférence, et pièce de repli. */
  into: RoomInfo
  fallback: RoomInfo | null
  label: string
  kind: 'door' | 'other'
  objectLabel: string
}

/** Pose une porte (ou un passage) sur un tronçon de mur, sans collision d'ouvertures ni de vantaux. Renvoie false si impossible. */
function placeDoor(b: Builder, req: DoorRequest, margin: number): boolean {
  const { run, width } = req
  const isDoor = req.kind === 'door'
  const hasDoor = (id: string) => b.doc.openings.some((o) => o.wallId === id && o.kind === 'door')
  let relaxed: { center: number } | null = null

  for (const center of centersFor(run.lo, run.hi, width, margin)) {
    const lo = center - width / 2
    let doc = b.doc
    let wall = run.wall
    if (isDoor) {
      // Sens du vantail : vers la pièce visée si le mur n'a pas déjà une porte (sinon on ne retourne pas ses ouvertures).
      const mx = (wall.a[0] + wall.b[0]) / 2
      const my = (wall.a[1] + wall.b[1]) / 2
      const len = wallLength(wall)
      const nx = (wall.b[1] - wall.a[1]) / len
      const ny = -(wall.b[0] - wall.a[0]) / len
      const tx = req.into.rect.x + req.into.rect.w / 2
      const ty = req.into.rect.y + req.into.rect.h / 2
      if ((tx - mx) * nx + (ty - my) * ny < 0 && !hasDoor(wall.id)) {
        doc = flipWall(b.doc, wall.id)
        wall = doc.walls.find((x) => x.id === wall.id)!
      }
    }
    const offset = offsetOf(wall, run.horizontal, lo, width)
    if (offset < 0 || offset + width > wallLength(wall)) continue
    if (!intervalFree(doc, wall.id, offset, width)) continue

    const opening: PlanOpening = {
      id: `o${b.nextOpening}`, wallId: wall.id, offset: Math.round(offset), width,
      height: 2100, sill: 0, kind: req.kind, label: req.objectLabel,
    }
    if (!isDoor) {
      b.doc = { ...doc, openings: [...doc.openings, opening] }
      b.nextOpening++
      return true
    }
    const box = swingBox(wall, opening)
    const fitsTarget = swingInside(box, req.into.rect)
    const fitsFallback = req.fallback !== null && swingInside(box, req.fallback.rect)
    const clash = b.swings.some((s) => boxOverlap(box, s.box))
    if (fitsTarget && !clash) {
      b.doc = { ...doc, openings: [...doc.openings, opening] }
      b.swings.push({ box, openingId: opening.id })
      b.nextOpening++
      return true
    }
    if (relaxed === null && (fitsTarget || fitsFallback)) relaxed = { center }
  }

  // Aucune position idéale : on garde la première position sans chevauchement d'ouvertures, et on le signale.
  const fallbackCenter = relaxed?.center ?? centersFor(run.lo, run.hi, width, margin)[0]
  if (fallbackCenter === undefined) return false
  const lo = fallbackCenter - width / 2
  const wall = run.wall
  const offset = offsetOf(wall, run.horizontal, lo, width)
  if (offset < 0 || offset + width > wallLength(wall) || !intervalFree(b.doc, wall.id, offset, width)) return false
  const opening: PlanOpening = { id: `o${b.nextOpening}`, wallId: wall.id, offset: Math.round(offset), width, height: 2100, sill: 0, kind: req.kind, label: req.objectLabel }
  b.doc = { ...b.doc, openings: [...b.doc.openings, opening] }
  const finalBox = swingBox(wall, opening)
  const clashes = b.swings.some((sw) => boxOverlap(finalBox, sw.box))
  b.swings.push({ box: finalBox, openingId: opening.id })
  b.nextOpening++
  // Une porte qui s'ouvre dans la pièce voisine (le mur porte déjà une porte, donc il n'est pas retourné) n'est pas une collision.
  if (clashes || !(req.fallback !== null && swingInside(finalBox, req.fallback.rect)) && !swingInside(finalBox, req.into.rect)) {
    b.issues.push({ code: 'OPENING_COLLISION', severity: 'warning', message: `${req.label} : le débattement de la porte gêne un mur, une pièce voisine ou une autre porte. Ajustez-la à la main.`, objectId: opening.id })
  }
  return true
}

const WINDOW_SPEC: Record<'living' | 'wet' | 'normal', { width: number; height: number; sill: number }> = {
  living: { width: 1800, height: 1200, sill: 900 },
  normal: { width: 1200, height: 1200, sill: 900 },
  wet: { width: 600, height: 600, sill: 1400 },
}

/**
 * Le mur donne-t-il vraiment sur l'extérieur à cet endroit ? On sonde un point 300 mm au-delà de sa face extérieure : s'il tombe
 * dans une pièce ou dans l'épaisseur d'un autre mur (fente de 20 à 40 cm entre deux pièces, double mur), le mur est « extérieur »
 * pour le calcul des murs mais pas pour la lumière : aucune fenêtre ni porte d'entrée n'y est posée.
 */
function exposed(doc: PlanDocument, rooms: readonly RoomInfo[], room: RoomInfo, run: Run, along: number): boolean {
  const t = run.wall.thickness
  const roomMid = run.horizontal ? room.rect.y + room.rect.h / 2 : room.rect.x + room.rect.w / 2
  const off = (roomMid < run.at ? 1 : -1) * (t / 2 + 300)
  const px = run.horizontal ? along : run.at + off
  const py = run.horizontal ? run.at + off : along
  // Une terrasse ou un balcon est de l'air libre : une fenêtre ou une porte qui donne dessus voit le jour.
  if (rooms.some((r) => r.kind !== 'terrace' && px >= r.rect.x && px <= r.rect.x + r.rect.w && py >= r.rect.y && py <= r.rect.y + r.rect.h)) return false
  if (rooms.some((r) => r.kind === 'terrace' && px >= r.rect.x && px <= r.rect.x + r.rect.w && py >= r.rect.y && py <= r.rect.y + r.rect.h)) return true
  return !doc.walls.some((w) => {
    const h = w.thickness / 2
    return px >= Math.min(w.a[0], w.b[0]) - h && px <= Math.max(w.a[0], w.b[0]) + h && py >= Math.min(w.a[1], w.b[1]) - h && py <= Math.max(w.a[1], w.b[1]) + h
  })
}

/** Pose une fenêtre sur le plus long tronçon extérieur libre d'une pièce. Renvoie le tronçon utilisé ou null. */
function placeWindow(
  b: Builder, room: RoomInfo, all: readonly RoomInfo[], spec: { width: number; height: number; sill: number }, margin: number, avoid: Set<string>,
  prefer: ReadonlyArray<{ horizontal: boolean; at: number; center: number }> = [], module = 0,
): boolean {
  const runs: Run[] = []
  const facesTerrace = (r: Run): boolean => {
    // Le mur est intérieur mais l'autre côté est un balcon ou une terrasse : la pièce y reçoit le jour.
    const mid = (r.lo + r.hi) / 2
    const roomMid = r.horizontal ? room.rect.y + room.rect.h / 2 : room.rect.x + room.rect.w / 2
    const off = (roomMid < r.at ? 1 : -1) * (r.wall.thickness / 2 + 300)
    const px = r.horizontal ? mid : r.at + off
    const py = r.horizontal ? r.at + off : mid
    return all.some((o) => o.kind === 'terrace' && px >= o.rect.x && px <= o.rect.x + o.rect.w && py >= o.rect.y && py <= o.rect.y + o.rect.h)
  }
  for (const s of sides(room.rect)) {
    runs.push(...wallRuns(b.doc, s.horizontal, s.at, s.from, s.to, 'exterior'))
    runs.push(...wallRuns(b.doc, s.horizontal, s.at, s.from, s.to, 'interior').filter(facesTerrace))
  }
  runs.sort((p, q) => q.hi - q.lo - (p.hi - p.lo) || p.at - q.at || p.lo - q.lo)
  for (const width of [spec.width, Math.max(600, Math.round((spec.width * 2) / 3 / 100) * 100)]) {
    for (const run of runs) {
      const key = `${run.wall.id}:${run.lo}`
      if (avoid.has(key)) continue
      const preferred = prefer.filter((p) => p.horizontal === run.horizontal && p.at === run.at).map((p) => p.center)
      for (const center of centersFor(run.lo, run.hi, width, margin, preferred, module)) {
        const offset = offsetOf(run.wall, run.horizontal, center - width / 2, width)
        if (offset < 0 || offset + width > wallLength(run.wall)) continue
        if (!intervalFree(b.doc, run.wall.id, offset, width, 300)) continue
        if (![center - width / 2, center, center + width / 2].every((a) => exposed(b.doc, all, room, run, a))) continue
        const opening: PlanOpening = { id: `o${b.nextOpening}`, wallId: run.wall.id, offset: Math.round(offset), width, height: spec.height, sill: spec.sill, kind: 'window', label: 'Fenêtre' }
        b.doc = { ...b.doc, openings: [...b.doc.openings, opening] }
        b.nextOpening++
        avoid.add(key)
        return true
      }
    }
  }
  return false
}

// ---------------------------------------------------------------------------------------------------------------------
// Graphe d'accès

/** Coût pour TRAVERSER une pièce afin d'en atteindre une autre : une circulation est presque gratuite, une chambre coûte cher. */
const TRANSIT: Record<RoomKind, number> = {
  corridor: 0.2, entry: 0.5, living: 1, stairs: 1, kitchen: 2, terrace: 2, other: 2, office: 3, laundry: 3, garage: 5, bath: 6, bedroom: 8, wc: 10,
}

const PRIVATE_KINDS: readonly RoomKind[] = ['bedroom', 'bath', 'wc']

interface AccessTree {
  parent: number[]
  /** Nombre de portes depuis l'entrée ; -1 : inaccessible. */
  depth: number[]
  via: Edge[]
}

function accessTree(rooms: readonly RoomInfo[], edges: readonly Edge[], entry: number, passable: (e: Edge) => boolean): AccessTree {
  const n = rooms.length
  const dist = new Array<number>(n).fill(Infinity)
  const parent = new Array<number>(n).fill(-1)
  const depth = new Array<number>(n).fill(-1)
  const via: Edge[] = new Array<Edge>(n)
  const done = new Array<boolean>(n).fill(false)
  dist[entry] = 0
  depth[entry] = 0
  for (let step = 0; step < n; step++) {
    let u = -1
    for (let i = 0; i < n; i++) if (!done[i] && (u === -1 || dist[i] < dist[u])) u = i
    if (u === -1 || dist[u] === Infinity) break
    done[u] = true
    for (const e of edges) {
      if (!passable(e)) continue
      const v = e.a === u ? e.b : e.b === u ? e.a : -1
      if (v === -1 || done[v]) continue
      let cost = 1 + (u === entry ? 0 : TRANSIT[rooms[u].kind])
      if (rooms[u].kind === 'bedroom' && rooms[v].kind === 'bedroom') cost += 20
      if (rooms[u].kind === 'bedroom' && rooms[v].kind === 'wc') cost += 20
      // Un WC ou une salle d'eau s'ouvre de préférence sur la circulation, pas sur le séjour ou la cuisine (le détour reste permis si c'est le seul accès).
      if ((rooms[v].kind === 'wc' || rooms[v].kind === 'bath') && (rooms[u].kind === 'living' || rooms[u].kind === 'kitchen')) cost += 1.5
      if (dist[u] + cost < dist[v]) { dist[v] = dist[u] + cost; parent[v] = u; via[v] = e; depth[v] = depth[u] + 1 }
    }
  }
  return { parent, depth, via }
}

function pathTo(tree: AccessTree, i: number): number[] {
  const out: number[] = []
  for (let k = i; k !== -1; k = tree.parent[k]) out.push(k)
  return out.reverse()
}

// ---------------------------------------------------------------------------------------------------------------------
// Analyse d'une disposition : ouvertures, contraintes dures, score

const clamp01 = (n: number): number => Math.min(1, Math.max(0, n))
const r1 = (n: number): number => Math.round(n * 10) / 10
const mFmt = (mm: number): string => new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(mm / 1000)

export interface Layout { placed: Placed[]; mode: 'compact' | 'exact' | 'couloir'; /** Surfaces agrandies (ou réduites) pour remplir une emprise imposée. */ scaled?: number }

function entryPriority(kind: RoomKind): number {
  return kind === 'entry' ? 0 : kind === 'living' ? 1 : kind === 'corridor' ? 2 : kind === 'kitchen' ? 3 : kind === 'office' ? 4 : kind === 'other' ? 5 : kind === 'stairs' ? 6 : 9
}

export function analyseLayout(layout: Layout, opts: Required<Pick<GenerateOptions, 'profile'>> & GenerateOptions): PlanCandidate | null {
  const profile = opts.profile
  const placed = layout.placed
  const doc0 = documentFromPlaced(placed)
  const rooms: RoomInfo[] = placed.map((p, i) => ({ index: i, id: `r${i + 1}`, src: p.r, kind: roomKindOf(p.r.name), rect: { x: p.x, y: p.y, w: p.w, h: p.h } }))
  const issues: PlanIssue[] = []
  const edges = adjacency(rooms)
  const minDoor = Math.min(profile.wetDoorWidth, profile.doorWidth)
  const passable = (e: Edge): boolean => e.hi - e.lo >= minDoor + 100

  // Géométrie valide ? (chevauchement, polygones, murs : une seule règle, celle de lib/plan.ts)
  const invalid = validatePlan(doc0)
  if (invalid.length > 0) {
    return {
      id: '', label: '', mode: layout.mode, doc: doc0, score: 0, criteria: [], valid: false, outer: { width: 0, depth: 0 }, entryRoomId: null, engine: PLAN_ENGINE_VERSION,
      issues: invalid.map((m): PlanIssue => ({ code: 'PLAN_INVALID', severity: 'blocking', message: m })),
    }
  }

  const minX = Math.min(...placed.map((p) => p.x)) - AUTO_GAP
  const minY = Math.min(...placed.map((p) => p.y)) - AUTO_GAP
  const outer = { width: Math.max(...placed.map((p) => p.x + p.w)) + AUTO_GAP - minX, depth: Math.max(...placed.map((p) => p.y + p.h)) + AUTO_GAP - minY }

  // --- Emprise disponible (contrainte dure)
  if (opts.envelope) {
    if (outer.width > opts.envelope.width || outer.depth > opts.envelope.depth) {
      issues.push({
        code: 'ROOM_OUTSIDE_ENVELOPE', severity: 'blocking',
        message: `Le bâtiment (${mFmt(outer.width)} × ${mFmt(outer.depth)} m, murs compris) dépasse l’emprise disponible (${mFmt(opts.envelope.width)} × ${mFmt(opts.envelope.depth)} m).`,
      })
    }
  }

  // --- Dimensions des pièces
  rooms.forEach((r) => {
    const side = Math.min(r.rect.w, r.rect.h)
    const need = profile.minSide[r.kind]
    const minArea = profile.minAreaM2[r.kind]
    const m2 = area(r.rect) / 1_000_000
    const unusable = r.kind === 'wc' ? 700 : 1000
    if (side < unusable) issues.push({ code: 'ROOM_TOO_SMALL', severity: 'blocking', message: `${r.src.name} : plus petit côté de ${mFmt(side)} m, inutilisable.`, objectId: r.id })
    else if (need !== undefined && side < need) issues.push({ code: 'ROOM_TOO_SMALL', severity: 'warning', message: `${r.src.name} : plus petit côté de ${mFmt(side)} m (seuil indicatif du profil : ${mFmt(need)} m).`, objectId: r.id })
    else if (minArea !== undefined && m2 < minArea) issues.push({ code: 'ROOM_TOO_SMALL', severity: 'warning', message: `${r.src.name} : ${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(m2)} m² (seuil indicatif du profil : ${minArea} m²).`, objectId: r.id })
    if (r.kind === 'corridor' && side < profile.corridorMinWidth) {
      issues.push({ code: 'CORRIDOR_TOO_NARROW', severity: side < 700 ? 'blocking' : 'warning', message: `${r.src.name} : largeur libre de ${mFmt(side)} m (seuil indicatif : ${mFmt(profile.corridorMinWidth)} m).`, objectId: r.id })
    }
  })

  const b: Builder = { doc: doc0, issues, swings: [], nextOpening: 1 }

  // --- Pièce d'entrée et porte d'entrée (sur un mur extérieur, éventuellement imposé)
  const wallMinX = Math.min(...doc0.walls.map((w) => Math.min(w.a[0], w.b[0])))
  const wallMaxX = Math.max(...doc0.walls.map((w) => Math.max(w.a[0], w.b[0])))
  const wallMinY = Math.min(...doc0.walls.map((w) => Math.min(w.a[1], w.b[1])))
  const wallMaxY = Math.max(...doc0.walls.map((w) => Math.max(w.a[1], w.b[1])))
  const sideOfRun = (r: Run): 'N' | 'S' | 'W' | 'E' | null =>
    r.horizontal ? (r.at === wallMinY ? 'N' : r.at === wallMaxY ? 'S' : null) : r.at === wallMinX ? 'W' : r.at === wallMaxX ? 'E' : null

  const entryCandidates = [...rooms].sort((p, q) => entryPriority(p.kind) - entryPriority(q.kind) || area(q.rect) - area(p.rect) || p.index - q.index)
  let entry: RoomInfo | null = null
  let entryRun: Run | null = null
  for (const room of opts.upperLevel ? [] : entryCandidates) {
    if (room.kind === 'bedroom' || room.kind === 'bath' || room.kind === 'wc' || room.kind === 'garage' || room.kind === 'terrace') continue
    const runs: Run[] = []
    for (const s of sides(room.rect)) {
      for (const run of wallRuns(doc0, s.horizontal, s.at, s.from, s.to, 'exterior')) {
        if (opts.entrySide && sideOfRun(run) !== opts.entrySide) continue
        if (run.hi - run.lo >= profile.entryDoorWidth + 100 && exposed(doc0, rooms, room, run, (run.lo + run.hi) / 2)) runs.push(run)
      }
    }
    if (runs.length === 0) continue
    runs.sort((p, q) => q.hi - q.lo - (p.hi - p.lo) || p.at - q.at || p.lo - q.lo)
    entry = room
    entryRun = runs[0]
    break
  }
  if (opts.upperLevel) {
    // L'escalier arrive dans la circulation ; à défaut dans le séjour, sinon dans la plus grande pièce de jour.
    entry = rooms.find((r) => r.kind === 'corridor') ?? rooms.find((r) => r.kind === 'living') ?? entryCandidates.find((r) => !['bedroom', 'bath', 'wc', 'terrace', 'garage'].includes(r.kind)) ?? null
    if (entry !== null) {
      issues.push(opts.stairsModeled ? {
        code: 'STAIRS_SHAFT', severity: 'info',
        message: `Niveau d’étage : aucune porte d’entrée sur la façade. L’escalier (cage en U réservée, même emplacement qu’au rez-de-chaussée) arrive sur « ${entry.src.name} » ; marches, trémie structurelle et garde-corps sont à faire dimensionner par un professionnel.`,
      } : {
        code: 'STAIRS_NOT_MODELED', severity: 'info',
        message: `Niveau d’étage : aucune porte d’entrée sur la façade. L’escalier arrive dans « ${entry.src.name} » ; il n’est pas modélisé (trémie, emmarchement, alignement avec l’étage du dessous) : à placer avec l’architecte.`,
      })
    } else {
      issues.push({ code: 'ENTRY_NOT_PLACEABLE', severity: 'blocking', message: 'Aucune pièce ne peut recevoir l’arrivée d’escalier.' })
    }
  } else if (entry === null || entryRun === null) {
    issues.push({
      code: 'ENTRY_NOT_PLACEABLE', severity: 'blocking',
      message: opts.entrySide
        ? `Aucune pièce pouvant servir d’entrée n’a de façade côté ${{ N: 'nord', S: 'sud', E: 'est', W: 'ouest' }[opts.entrySide]} dans cette disposition.`
        : 'Aucune pièce pouvant servir d’entrée n’a de façade assez longue pour une porte.',
    })
  } else if (entryRun !== null && entry !== null) {
    placeDoor(b, { run: entryRun, width: profile.entryDoorWidth, into: entry, fallback: null, label: `Entrée (${entry.src.name})`, kind: 'door', objectLabel: 'Porte d’entrée' }, profile.doorCornerMargin)
  }

  // --- Graphe d'accès et portes intérieures
  let tree: AccessTree = { parent: rooms.map(() => -1), depth: rooms.map(() => -1), via: [] }
  if (entry !== null) {
    tree = accessTree(rooms, edges, entry.index, passable)
    const order = rooms.map((r) => r.index).filter((i) => i !== entry!.index && tree.parent[i] !== -1).sort((p, q) => tree.depth[p] - tree.depth[q] || p - q)
    for (const i of order) {
      const e = tree.via[i]
      const parent = rooms[tree.parent[i]]
      const child = rooms[i]
      const runs = wallRuns(b.doc, e.horizontal, e.at, e.lo, e.hi, 'interior').sort((p, q) => q.hi - q.lo - (p.hi - p.lo) || p.lo - q.lo)
      const wet = child.kind === 'wc' || child.kind === 'bath'
      const width = wet ? profile.wetDoorWidth : profile.doorWidth
      const stairs = child.kind === 'stairs' || parent.kind === 'stairs'
      const ok = runs.some((run) => placeDoor(b, { run, width: stairs ? 1000 : width, into: child, fallback: parent, label: `${parent.src.name} → ${child.src.name}`, kind: stairs ? 'other' : 'door', objectLabel: stairs ? 'Accès escalier' : 'Porte' }, profile.doorCornerMargin))
      if (!ok) issues.push({ code: 'DOOR_NOT_ON_WALL', severity: 'blocking', message: `${parent.src.name} → ${child.src.name} : aucun mur commun assez long pour poser une porte.`, objectId: child.id })
    }
    // Passage cuisine ↔ séjour : une cuisine contiguë au séjour s'ouvre dessus, sans porte, si ce n'est pas déjà le lien principal.
    for (const e of edges) {
      const A = rooms[e.a]
      const B = rooms[e.b]
      const pair = (A.kind === 'kitchen' && B.kind === 'living') || (A.kind === 'living' && B.kind === 'kitchen')
      if (!pair || !passable(e)) continue
      const linked = tree.via[e.a] === e || tree.via[e.b] === e
      if (linked) continue
      const width = Math.min(profile.passageWidth, Math.floor((e.hi - e.lo - 2 * profile.doorCornerMargin) / 100) * 100)
      if (width < 800) continue
      const runs = wallRuns(b.doc, e.horizontal, e.at, e.lo, e.hi, 'interior').sort((p, q) => q.hi - q.lo - (p.hi - p.lo))
      for (const run of runs) if (placeDoor(b, { run, width, into: A, fallback: B, label: 'Passage cuisine-séjour', kind: 'other', objectLabel: 'Passage' }, profile.doorCornerMargin)) break
    }
    rooms.forEach((r) => {
      if (r.index !== entry!.index && tree.parent[r.index] === -1) {
        issues.push({ code: 'NO_ACCESS_PATH', severity: 'blocking', message: `${r.src.name} : aucune porte possible vers le reste du logement (pas de mur commun assez long avec une pièce accessible).`, objectId: r.id })
      }
    })
  }

  // --- Fenêtres
  const avoid = new Set<string>()
  const windowCount = new Map<string, number>()
  for (const r of rooms) {
    if (r.kind === 'corridor' || r.kind === 'stairs' || r.kind === 'garage' || r.kind === 'terrace') continue
    const wet = r.kind === 'bath' || r.kind === 'wc' || r.kind === 'laundry'
    const spec = wet ? WINDOW_SPEC.wet : r.kind === 'living' ? WINDOW_SPEC.living : WINDOW_SPEC.normal
    let count = 0
    const wanted = r.kind === 'living' && r.rect.w * r.rect.h > 20_000_000 ? 2 : 1
    for (let k = 0; k < wanted; k++) if (placeWindow(b, r, rooms, spec, profile.windowCornerMargin, avoid, opts.alignWith ?? [], opts.windowModule ?? 0)) count++
    windowCount.set(r.id, count)
    if (count === 0) {
      if (profile.daylightRequired.includes(r.kind)) {
        issues.push({ code: 'WINDOW_MISSING', severity: 'blocking', message: `${r.src.name} : aucune façade libre pour une fenêtre, alors qu’un jour naturel est exigé. Aucune fenêtre n’est dessinée au hasard.`, objectId: r.id })
      } else if (wet) {
        issues.push({ code: 'WET_ROOM_VENTILATION', severity: 'warning', message: `${r.src.name} : pas de fenêtre possible ; une ventilation mécanique est à prévoir et à faire valider.`, objectId: r.id })
      }
    }
  }

  // --- Validation finale du document complet (portes et fenêtres sur des murs valides, sans chevauchement)
  const finalErrors = validatePlan(b.doc)
  for (const m of finalErrors) issues.push({ code: /Ouverture/.test(m) ? 'DOOR_NOT_ON_WALL' : 'PLAN_INVALID', severity: 'blocking', message: m })

  // --- Accès sensibles (souples, mais signalés)
  const wcViaBedroom: string[] = []
  const bedViaBedroom: string[] = []
  if (entry !== null) {
    for (const r of rooms) {
      if (r.index === entry.index || tree.parent[r.index] === -1) continue
      const path = pathTo(tree, r.index).slice(1, -1).map((i) => rooms[i])
      if (r.kind === 'wc' && path.some((p) => p.kind === 'bedroom')) wcViaBedroom.push(r.src.name)
      if (r.kind === 'bedroom' && path.some((p) => p.kind === 'bedroom')) bedViaBedroom.push(r.src.name)
    }
  }
  for (const name of wcViaBedroom) issues.push({ code: 'PRIVACY_PATH', severity: 'warning', message: `${name} : accessible seulement en traversant une chambre.` })
  for (const name of bedViaBedroom) issues.push({ code: 'PRIVACY_PATH', severity: 'warning', message: `${name} : une chambre est un passage obligé pour y accéder.` })

  if (layout.mode !== 'exact') {
    const moved = rooms.filter((r) => {
      const a = [r.rect.w, r.rect.h].sort((x, y) => y - x)
      const wanted = [Math.round(r.src.length * 1000), Math.round(r.src.width * 1000)].sort((x, y) => y - x)
      return Math.abs(a[0] - wanted[0]) > 0.1 * wanted[0] || Math.abs(a[1] - wanted[1]) > 0.1 * wanted[1]
    })
    if (moved.length > 0) issues.push({ code: 'DIMENSIONS_ADJUSTED', severity: 'info', message: `Surfaces conservées, dimensions ajustées de plus de 10 % pour aligner les murs : ${moved.map((r) => r.src.name).join(', ')}.` })
  }
  if (layout.scaled !== undefined && Math.abs(layout.scaled - 1) > 0.02) {
    const pct = Math.round(Math.abs(layout.scaled - 1) * 100)
    issues.push({ code: 'AREAS_RESIZED', severity: 'info', message: `Surfaces des pièces ${layout.scaled > 1 ? 'agrandies' : 'réduites'} d’environ ${pct} % pour remplir exactement l’emprise imposée (${mFmt(outer.width)} × ${mFmt(outer.depth)} m hors tout). Les pièces gardent leurs proportions d’ensemble ; à valider.` })
  }
  issues.push({ code: 'STRUCTURE_REVIEW', severity: 'info', message: 'Murs porteurs, portées, linteaux, réseaux et sécurité incendie non vérifiés : avis d’un professionnel requis avant tout usage pour l’exécution.' })

  const valid = !issues.some((i) => i.severity === 'blocking')

  // ------------------------------------------------------------------------------------------------------------------
  // Score (guide, section 5) : calculé pour toutes les variantes, mais ramené à 0 si une contrainte dure est violée.
  const W = profile.weights
  const n = rooms.length
  const criteria: CriterionResult[] = []
  const add = (key: CriterionKey, fraction: number, note: string) => criteria.push({ key, label: CRITERION_LABEL[key], weight: W[key], points: r1(clamp01(fraction) * W[key]), note })

  // 1. Circulation
  {
    const others = rooms.filter((r) => entry !== null && r.index !== entry.index)
    const depths = others.map((r) => (tree.depth[r.index] === -1 ? 5 : tree.depth[r.index]))
    const avg = depths.length === 0 ? 1 : depths.reduce((s, d) => s + d, 0) / depths.length
    const privateTransit = others.filter((r) => tree.parent[r.index] !== -1 && tree.parent[r.index] !== entry!.index && PRIVATE_KINDS.includes(rooms[tree.parent[r.index]].kind)).length
    const corridorShare = rooms.filter((r) => r.kind === 'corridor').reduce((s, r) => s + area(r.rect), 0) / Math.max(1, rooms.reduce((s, r) => s + area(r.rect), 0))
    let f = clamp01(1 - (avg - 1.3) / 2.5)
    f *= 1 - 0.5 * Math.min(1, (privateTransit / Math.max(1, n - 1)) * 3)
    if (corridorShare > 0.15) f *= 0.85
    add('circulation', f, `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(avg)} porte(s) en moyenne depuis l’entrée${privateTransit > 0 ? `, ${privateTransit} pièce(s) desservie(s) à travers une pièce privée` : ''}${corridorShare > 0.15 ? ', circulations trop étendues' : ''}.`)
  }

  // 2. Relations
  {
    let got = 0
    let total = 0
    const notes: string[] = []
    const rel = (weight: number, ok: boolean, label: string) => { total += weight; if (ok) got += weight; else notes.push(label) }
    const adjacent = (p: RoomKind, q: RoomKind) => edges.some((e) => passable(e) && ((rooms[e.a].kind === p && rooms[e.b].kind === q) || (rooms[e.a].kind === q && rooms[e.b].kind === p)))
    const kitchens = rooms.filter((r) => r.kind === 'kitchen')
    const livings = rooms.filter((r) => r.kind === 'living')
    if (kitchens.length > 0 && livings.length > 0) kitchens.forEach((k) => rel(3, edges.some((e) => passable(e) && (e.a === k.index || e.b === k.index) && rooms[e.a === k.index ? e.b : e.a].kind === 'living'), `${k.src.name} non contiguë au séjour`))
    if (entry !== null && livings.length > 0 && entry.kind !== 'living') rel(2, adjacent('entry', 'living') || entry.kind === 'corridor' || edges.some((e) => passable(e) && (e.a === entry!.index || e.b === entry!.index) && rooms[e.a === entry!.index ? e.b : e.a].kind === 'living'), 'entrée éloignée du séjour')
    const hasWet = rooms.some((r) => r.kind === 'bath' || r.kind === 'wc')
    if (hasWet && entry !== null) {
      rooms.filter((r) => r.kind === 'bedroom').forEach((bed) => {
        const near = rooms.some((w) => (w.kind === 'bath' || w.kind === 'wc') && tree.parent[w.index] !== -1 && tree.parent[bed.index] !== -1 && (tree.parent[w.index] === bed.index || tree.parent[bed.index] === w.index || tree.parent[w.index] === tree.parent[bed.index]))
        rel(2, near, `${bed.src.name} loin d’un point d’eau`)
      })
    }
    if (rooms.some((r) => r.kind === 'wc')) rel(3, wcViaBedroom.length === 0, 'WC derrière une chambre')
    if (rooms.filter((r) => r.kind === 'bedroom').length > 1) rel(3, bedViaBedroom.length === 0, 'chambre traversée pour en atteindre une autre')
    if (rooms.some((r) => r.kind === 'garage') && rooms.some((r) => r.kind === 'bedroom')) rel(1.5, !adjacent('garage', 'bedroom'), 'chambre contiguë au garage')
    add('relations', total === 0 ? 1 : got / total, total === 0 ? 'Aucune relation à contrôler avec ce programme.' : notes.length === 0 ? 'Toutes les relations contrôlées sont respectées.' : `À améliorer : ${notes.join(' ; ')}.`)
  }

  // 3. Formes et dimensions
  {
    let sum = 0
    let bad = 0
    for (const r of rooms) {
      const hi = Math.max(r.rect.w, r.rect.h)
      const lo = Math.min(r.rect.w, r.rect.h)
      const aspectOk = hi / lo <= profile.maxAspect ? 1 : clamp01(1 - (hi / lo - profile.maxAspect) / 2)
      const need = profile.minSide[r.kind] ?? 1000
      const sideOk = clamp01(lo / need)
      const wanted = [Math.round(r.src.length * 1000), Math.round(r.src.width * 1000)].sort((x, y) => y - x)
      const dev = Math.max(Math.abs(hi - wanted[0]) / wanted[0], Math.abs(lo - wanted[1]) / wanted[1])
      const fidelity = 1 - clamp01(dev / 0.4)
      const f = 0.45 * aspectOk + 0.35 * sideOk + 0.2 * fidelity
      if (f < 0.85) bad++
      sum += f
    }
    add('forms', sum / n, bad === 0 ? 'Toutes les pièces ont une forme et des dimensions utilisables.' : `${bad} pièce(s) allongée(s), étroite(s) ou éloignée(s) des dimensions saisies.`)
  }

  // 4. Lumière et ventilation potentielles
  {
    let got = 0
    let total = 0
    for (const r of rooms) {
      const required = profile.daylightRequired.includes(r.kind)
      const wet = r.kind === 'bath' || r.kind === 'wc'
      if (!required && !wet) continue
      const weight = required ? 1 : 0.5
      total += weight
      if ((windowCount.get(r.id) ?? 0) > 0) got += weight
    }
    add('light', total === 0 ? 1 : got / total, total === 0 ? 'Aucune pièce à éclairer naturellement.' : `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(got)} sur ${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(total)} (pondéré) des pièces à éclairer ont une fenêtre. Orientation au soleil non évaluée.`)
  }

  // 5. Intimité et séparation des zones
  {
    const beds = rooms.filter((r) => r.kind === 'bedroom')
    const clean = beds.filter((bed) => entry === null || tree.parent[bed.index] === -1 ? false : !pathTo(tree, bed.index).slice(1, -1).some((i) => PRIVATE_KINDS.includes(rooms[i].kind))).length
    const partA = beds.length === 0 ? 1 : clean / beds.length
    const dayRooms = rooms.filter((r) => ['living', 'kitchen', 'entry'].includes(r.kind))
    const nightRooms = rooms.filter((r) => r.kind === 'bedroom' || r.kind === 'bath')
    let partB = 1
    if (dayRooms.length > 0 && nightRooms.length > 0) {
      const centroid = (list: RoomInfo[]) => {
        const tot = list.reduce((s, r) => s + area(r.rect), 0)
        return [list.reduce((s, r) => s + (r.rect.x + r.rect.w / 2) * area(r.rect), 0) / tot, list.reduce((s, r) => s + (r.rect.y + r.rect.h / 2) * area(r.rect), 0) / tot]
      }
      const c1 = centroid(dayRooms)
      const c2 = centroid(nightRooms)
      const total = rooms.reduce((s, r) => s + area(r.rect), 0)
      partB = clamp01(Math.hypot(c1[0] - c2[0], c1[1] - c2[1]) / (0.35 * Math.sqrt(total)))
    }
    add('privacy', 0.6 * partA + 0.4 * partB, beds.length === 0 ? 'Pas de chambre : séparation jour-nuit non applicable.' : `${clean} chambre(s) sur ${beds.length} sans traverser de pièce privée ; zones jour et nuit ${partB >= 0.9 ? 'bien séparées' : 'peu séparées'}.`)
  }

  // 6. Compacité
  {
    const eff = rooms.reduce((s, r) => s + area(r.rect), 0) / (outer.width * outer.depth)
    const aspect = Math.max(outer.width, outer.depth) / Math.min(outer.width, outer.depth)
    const f = clamp01((eff - 0.55) / 0.33) * (aspect <= 1.8 ? 1 : clamp01(1 - (aspect - 1.8) * 0.3))
    add('compactness', f, `${Math.round(eff * 100)} % de l’emprise hors tout est de la surface utile ; proportions ${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(aspect)} : 1.`)
  }

  // 7. Structure et réseaux
  {
    const f1 = clamp01(1 - (doc0.walls.length - 2 * n) / (3 * n))
    const wetRooms = rooms.filter((r) => r.kind === 'kitchen' || r.kind === 'bath' || r.kind === 'wc' || r.kind === 'laundry')
    const grouped = wetRooms.filter((r) => edges.some((e) => (e.a === r.index || e.b === r.index) && wetRooms.some((o) => o.index === (e.a === r.index ? e.b : e.a)))).length
    const f2 = wetRooms.length <= 1 ? 1 : grouped / wetRooms.length
    add('structure', 0.5 * f1 + 0.5 * f2, `${doc0.walls.length} murs pour ${n} pièces ; ${grouped} pièce(s) d’eau sur ${wetRooms.length} regroupée(s) avec une autre.`)
  }

  // 8. Façade
  {
    const ext = doc0.walls.filter((w) => w.kind === 'exterior').reduce((s, w) => s + wallLength(w), 0)
    const perimeter = 2 * ((outer.width - AUTO_GAP) + (outer.depth - AUTO_GAP))
    const ratio = ext / perimeter
    add('facade', 1 - clamp01((ratio - 1) / 0.5), `Murs extérieurs = ${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(ratio)} × le périmètre du rectangle englobant (1 : façade simple).`)
  }

  const raw = criteria.reduce((s, c) => s + c.points, 0)
  return {
    id: '', label: '', mode: layout.mode, doc: b.doc, score: valid ? Math.round(raw) : 0, criteria, issues: sortIssues(issues), valid,
    outer, entryRoomId: entry?.id ?? null, engine: PLAN_ENGINE_VERSION,
  }
}

const SEVERITY_ORDER: Record<IssueSeverity, number> = { blocking: 0, warning: 1, info: 2 }
const sortIssues = (list: PlanIssue[]): PlanIssue[] => [...list].sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity])

/** Note « brute » (même pour une variante rejetée) : sert à classer les rejetées entre elles. */
const rawScore = (c: PlanCandidate): number => c.criteria.reduce((s, x) => s + x.points, 0)


// ---------------------------------------------------------------------------------------------------------------------
// Disposition à COULOIR CENTRAL
//
//   ┌───────────────┬──────────────────┬───────────────┐
//   │ Entrée        │                  │ Cuisine       │   bande JOUR : façade nord
//   │ ───────────── │      Séjour      │ ───────────── │   (entrée / WC et cuisine / buanderie empilés)
//   │ WC            │                  │ Buanderie     │
//   ├───────────────┴──────────────────┴───────────────┤
//   │                   COULOIR                        │   circulation : pleine largeur, 1,10 m
//   ├────────────┬───────────┬───────────┬─────────────┤
//   │ Chambre    │ Chambre 2 │ Chambre 3 │ Salle de    │   bande NUIT : façade sud, chaque pièce
//   │ parentale  │           │           │ bain        │   s'ouvre sur le couloir
//   └────────────┴───────────┴───────────┴─────────────┘
//
// Les SURFACES saisies sont conservées (largeur = surface / profondeur de bande) ; les côtés sont ajustés, et la variante
// le signale. Le couloir est un élément CALCULÉ : sa largeur est celle du profil, sa longueur celle du bâtiment.
// Chaque pièce de vie ou de nuit touche la façade (jour naturel) ; les petites pièces de service (WC, buanderie) sont
// empilées derrière l'entrée ou la cuisine, côté couloir.

const SPINE_CORRIDOR = 1100 // largeur minimale du couloir central (le profil peut l'augmenter)
const SPINE_MIN_COLUMN = 1100

interface SpineColumn { rooms: SourceRoom[]; stacked: boolean }
interface SpineCandidate { placed: Placed[]; cost: number; outerW: number; outerD: number; /** Facteur moyen appliqué aux surfaces (1 = surfaces saisies). */ scale: number }

function spineLayouts(usable: readonly SourceRoom[], profile: RuleProfile, fit?: { w: number; d: number }): SpineCandidate[] {
  const G = AUTO_GAP
  const mm = (m: number) => Math.round(m * 1000)
  const kind = (r: SourceRoom): RoomKind => roomKindOf(r.name)
  const areaOf = (r: SourceRoom): number => mm(r.length) * mm(r.width)
  const corridor = usable.find((r) => kind(r) === 'corridor') ?? null
  let pool = usable.filter((r) => r !== corridor)
  const pop = (k: RoomKind): SourceRoom | null => { const i = pool.findIndex((r) => kind(r) === k); return i < 0 ? null : pool.splice(i, 1)[0] }

  const entry = pop('entry')
  const kitchen = pop('kitchen')
  const living = pop('living')
  // Un petit WC (côté court jusqu'à 1,4 m) prend place dans la bande du couloir, à son extrémité : il garde ses dimensions et s'ouvre sur le couloir.
  const wcIndex = pool.findIndex((r) => kind(r) === 'wc' && Math.min(mm(r.length), mm(r.width)) <= 1400 && Math.max(mm(r.length), mm(r.width)) <= 2600)
  const wcRoom = wcIndex < 0 ? null : pool.splice(wcIndex, 1)[0]
  const laundry = entry || kitchen ? pop('laundry') : null
  const CW = Math.max(SPINE_CORRIDOR, profile.corridorMinWidth, wcRoom ? Math.min(mm(wcRoom.length), mm(wcRoom.width)) : 0)
  const nightPool = pool.filter((r) => ['bedroom', 'bath', 'wc'].includes(kind(r)))
  const otherDay = pool.filter((r) => !nightPool.includes(r))
  if (nightPool.length === 0 || (!entry && !kitchen && !living && otherDay.length === 0)) return []

  const dayCols: SpineColumn[] = []
  // Buanderie empilée derrière l'entrée (côté couloir) ; à défaut, derrière la cuisine.
  if (entry) dayCols.push(laundry ? { rooms: [entry, laundry], stacked: true } : { rooms: [entry], stacked: false })
  if (living) dayCols.push({ rooms: [living], stacked: false })
  if (kitchen) dayCols.push(laundry && !entry ? { rooms: [kitchen, laundry], stacked: true } : { rooms: [kitchen], stacked: false })
  for (const r of otherDay) dayCols.push({ rooms: [r], stacked: false })

  let beds = nightPool.filter((r) => kind(r) === 'bedroom').sort((a, b) => areaOf(b) - areaOf(a))
  const baths = nightPool.filter((r) => kind(r) === 'bath')
  const wcs = nightPool.filter((r) => kind(r) === 'wc')

  // Les deux bandes doivent avoir des surfaces proches, sinon l'une est démesurément profonde. Quand la nuit pèse beaucoup plus que
  // le jour (étage de chambres, petit séjour), des chambres passent côté jour : elles touchent la façade nord et le couloir tout autant.
  const sumArea = (list: SourceRoom[]) => list.reduce((t, r) => t + areaOf(r), 0)
  const dayArea = dayCols.reduce((t, c) => t + sumArea(c.rooms), 0)
  let nightArea = sumArea(beds) + sumArea(baths) + sumArea(wcs)
  let dayBalanced = dayArea
  while (beds.length > 1 && nightArea > dayBalanced * 1.25) {
    let pick = -1
    let gap = Math.abs(nightArea - dayBalanced)
    for (let i = 1; i < beds.length; i++) {
      const g = Math.abs(nightArea - areaOf(beds[i]) - (dayBalanced + areaOf(beds[i])))
      if (g < gap) { gap = g; pick = i }
    }
    if (pick < 0) break
    const [moved] = beds.splice(pick, 1)
    dayCols.push({ rooms: [moved], stacked: false })
    nightArea -= areaOf(moved)
    dayBalanced += areaOf(moved)
  }
  beds = [...beds]
  const single = (r: SourceRoom): SpineColumn => ({ rooms: [r], stacked: false })
  const orders: SpineColumn[][] = [
    [...beds, ...baths, ...wcs].map(single),
    [...beds.slice(0, 1), ...baths, ...beds.slice(1), ...wcs].map(single),
  ]
  const synthetic: SourceRoom = { id: 'couloir-auto', name: 'Couloir', length: 1, width: 1, height: Math.max(...usable.map((r) => r.height)) }
  const spine = corridor ?? synthetic

  // k : facteur d'agrandissement des surfaces (1 = surfaces saisies). Il ne sert qu'au remplissage d'une emprise imposée.
  const widthAt = (col: SpineColumn, h: number, k = 1): number => {
    const a = col.rooms.reduce((s, r) => s + areaOf(r), 0) * k
    const w = Math.ceil(a / (col.stacked ? h - G : h))
    return col.stacked ? w : Math.max(w, SPINE_MIN_COLUMN)
  }
  const bandAt = (cols: SpineColumn[], h: number, k = 1): number => cols.reduce((s, c) => s + widthAt(c, h, k), 0) + (cols.length - 1) * G

  /** Construit une disposition : largeur totale W, profondeurs de bande hN (jour) et hS (nuit), facteurs de surface kN et kS. */
  const build = (nightCols: SpineColumn[], W: number, hN: number, hS: number, kN: number, kS: number, checkRatio: boolean): SpineCandidate | null => {
    const placed: Placed[] = []
    const yCorridor = hN + G
    const yNight = yCorridor + CW + G
    let ok = true
    const lay = (cols: SpineColumn[], y0: number, h: number, k: number) => {
      const widths = cols.map((c) => widthAt(c, h, k))
      const rest = W - (widths.reduce((s, v) => s + v, 0) + (cols.length - 1) * G)
      widths[widths.indexOf(Math.max(...widths))] += rest // l'arrondi est absorbé par la colonne la plus large
      let x = 0
      cols.forEach((c, i) => {
        const w = widths[i]
        if (!c.stacked) {
          placed.push({ r: c.rooms[0], x, y: y0, w, h })
        } else {
          const dRear = Math.round((areaOf(c.rooms[0]) * k) / w)
          const dFront = h - G - dRear
          if (dRear < 900 || dFront < 800) ok = false
          placed.push({ r: c.rooms[0], x, y: y0, w, h: dRear }, { r: c.rooms[1], x, y: y0 + dRear + G, w, h: dFront })
        }
        x += w + G
      })
    }
    lay(dayCols, 0, hN, kN)
    lay(nightCols, yNight, hS, kS)
    if (!ok) return null
    if (wcRoom) {
      const wcW = Math.ceil(areaOf(wcRoom) / CW)
      if (W - wcW - G < 2000) return null // couloir trop court une fois le WC placé
      placed.push({ r: wcRoom, x: 0, y: yCorridor, w: wcW, h: CW }, { r: spine, x: wcW + G, y: yCorridor, w: W - wcW - G, h: CW })
    } else placed.push({ r: spine, x: 0, y: yCorridor, w: W, h: CW })

    let aspectCost = 0
    for (const p of placed) {
      if (p.r === spine) continue
      const a = Math.max(p.w, p.h) / Math.min(p.w, p.h)
      if (a > (kind(p.r) === 'laundry' ? 4.5 : 3.2)) return null
      aspectCost += Math.abs(Math.log(a / 1.3))
    }
    const H = yNight + hS
    const ratio = W / H
    if (checkRatio && (ratio < 0.7 || ratio > 2.4)) return null
    return { placed, cost: aspectCost / placed.length + Math.abs(Math.log(ratio / 1.25)), outerW: W + 2 * G, outerD: H + 2 * G, scale: (kN + kS) / 2 }
  }

  const out: SpineCandidate[] = []
  orders.forEach((nightCols) => {
    if (nightCols.length === 0) return
    const found: SpineCandidate[] = []

    if (fit) {
      // Emprise imposée : on cherche la profondeur de bande jour (hN) et le facteur de surface (k) qui remplissent EXACTEMENT W × D.
      // Chaque bande a son facteur ; on ne garde que les cas où ils sont presque égaux (les pièces grandissent de façon homogène).
      const Wr = fit.w, Dr = fit.d
      const solve = (cols: SpineColumn[], h: number): number | null => {
        let lo = 0.6, hi = 3
        if (bandAt(cols, h, hi) < Wr || bandAt(cols, h, lo) > Wr) return null
        for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (bandAt(cols, h, mid) <= Wr) lo = mid; else hi = mid }
        return lo
      }
      for (let hN = 2600; hN <= Dr - 2 * G - CW - 2200; hN += 20) {
        const hS = Dr - 2 * G - CW - hN
        const kN = solve(dayCols, hN)
        const kS = solve(nightCols, hS)
        if (kN === null || kS === null || Math.abs(kN - kS) > 0.12 || Math.min(kN, kS) < 0.97) continue
        const c = build(nightCols, Wr, hN, hS, kN, kS, false)
        if (c) { c.cost += Math.abs(kN - kS) * 2; found.push(c) }
      }
      found.sort((x, y) => x.cost - y.cost)
      const distinct: SpineCandidate[] = []
      for (const c of found) if (!distinct.some((d) => Math.abs(d.placed.length - c.placed.length) === 0 && d.placed.every((p, i) => Math.abs(p.h - c.placed[i].h) < 300))) distinct.push(c)
      out.push(...distinct.slice(0, 4))
      return
    }

    for (let hN = 3000; hN <= 6000; hN += 100) {
      const W = bandAt(dayCols, hN)
      // Profondeur de la bande nuit qui donne la même largeur totale : bandAt est décroissante en h.
      let hS = -1
      for (let h = 2200; h <= 7000; h += 10) if (bandAt(nightCols, h) <= W) { hS = h; break }
      if (hS < 0) continue
      const c = build(nightCols, W, hN, hS, 1, 1, true)
      if (c) found.push(c)
    }
    found.sort((a, b) => a.cost - b.cost)
    // Variantes réellement différentes : pas deux largeurs à moins de 40 cm l'une de l'autre.
    const distinct: SpineCandidate[] = []
    for (const c of found) if (!distinct.some((d) => Math.abs(d.outerW - c.outerW) < 400)) distinct.push(c)
    out.push(...distinct.slice(0, 5))
  })
  return out
}

// ---------------------------------------------------------------------------------------------------------------------
// Point d'entrée

/**
 * Génère plusieurs variantes de plan à partir des pièces d'un niveau, les contrôle et les classe.
 * Les variantes valides (aucune contrainte dure violée) viennent d'abord, de la meilleure à la moins bonne ; les rejetées
 * suivent, avec la raison. Si le programme est infaisable, la liste ne contient que des rejetées : jamais de fausse réussite.
 */
export function generatePlanCandidates(source: readonly SourceRoom[], options: GenerateOptions = {}): GenerationResult {
  const profile = options.profile ?? DEFAULT_PROFILE
  const opts = { ...options, profile }
  const mm = (m: number) => Math.round(m * 1000)
  const usable = source.filter((r) => Number.isFinite(r.length) && Number.isFinite(r.width) && mm(r.length) >= 1000 && mm(r.width) >= 1000 && r.id !== '')
  const skipped = source.filter((r) => !usable.includes(r)).map((r) => r.name)

  const hypotheses = [
    'Le nord est supposé en haut du plan : l’orientation réelle du terrain n’est pas connue, la lumière n’est donc pas évaluée selon le soleil.',
    `Murs de ${AUTO_GAP} mm partout (le mur entre deux pièces est partagé), sans distinction entre murs porteurs et cloisons : épaisseurs et structure à confirmer.`,
    `${profile.name}. Largeurs de porte : ${mFmt(profile.doorWidth)} m (${mFmt(profile.wetDoorWidth)} m pour WC et salle d’eau).`,
    'Les fenêtres sont posées seulement sur des murs extérieurs libres ; sans façade libre, aucune fenêtre n’est inventée et l’alerte le dit.',
    'Les surfaces des pièces viennent de la saisie du projet ; le mode compact les conserve mais ajuste les dimensions.',
  ]
  if (usable.length === 0) return { candidates: [], skipped, hypotheses, diagnostics: [], engine: PLAN_ENGINE_VERSION }

  const layouts: Layout[] = []
  const seen = new Set<string>()
  const addLayout = (placed: Placed[], mode: 'compact' | 'exact' | 'couloir', scaled?: number) => {
    const key = `${mode}:${placed.map((p) => `${p.x},${p.y},${p.w},${p.h}`).join(';')}`
    if (seen.has(key)) return
    seen.add(key)
    layouts.push({ placed, mode, scaled })
  }
  if (usable.length >= 3 && !options.keepDimensions) {
    const compact = packCompactCandidates(usable.map((r) => ({ r, area: mm(r.length) * mm(r.width) })))
    for (const c of compact) if (c.score < 50) addLayout(c.placed, 'compact')
    // Couloir central : on garde en priorité les dispositions qui tiennent dans l'emprise ; sinon les plus petites, pour chiffrer le manque.
    const spine = spineLayouts(usable, profile)
    const env = options.envelope
    const fits = (c: SpineCandidate) => env != null && ((c.outerW <= env.width && c.outerD <= env.depth) || (c.outerW <= env.depth && c.outerD <= env.width))
    let pool = spine
    if (env) {
      const inside = spine.filter(fits)
      pool = inside.length > 0 ? inside : [...spine].sort((a, b) => a.outerW * a.outerD - b.outerW * b.outerD).slice(0, 3)
    }
    for (const c of pool.slice(0, 10)) addLayout(c.placed, 'couloir')
    // Emprise imposée à remplir exactement (étage aligné sur le niveau du dessous) : dans les deux orientations.
    if (env && options.fillEnvelope) {
      const w = env.width - 2 * AUTO_GAP, d = env.depth - 2 * AUTO_GAP
      for (const [fw, fd] of [[w, d], [d, w]] as const) for (const c of spineLayouts(usable, profile, { w: fw, d: fd })) addLayout(c.placed, 'couloir', c.scale)
    }
  }
  const sizes = usable.map((r) => ({ r, w: Math.max(mm(r.length), mm(r.width)), h: Math.min(mm(r.length), mm(r.width)) }))
  const exact = packRoomsCandidates(sizes).sort((a, b) => a.score - b.score)
  for (const c of exact.slice(0, 8)) addLayout(c.placed, 'exact')

  // Pour chaque disposition, la meilleure de ses 8 symétries (l'entrée, les façades et l'emprise en dépendent).
  const best: PlanCandidate[] = []
  for (const layout of layouts) {
    let top: PlanCandidate | null = null
    for (const t of transforms(layout.placed)) {
      const c = analyseLayout({ placed: t, mode: layout.mode, scaled: layout.scaled }, opts)
      if (c === null) continue
      const better = top === null || (c.valid && !top.valid) || (c.valid === top.valid && (c.valid ? c.score > top.score : rawScore(c) > rawScore(top)))
      if (better) top = c
    }
    if (top !== null) best.push(top)
  }

  let valid = best.filter((c) => c.valid).sort((a, b) => b.score - a.score)
  if (options.fillEnvelope && options.envelope) {
    // Emprise à remplir : les variantes qui la remplissent exactement passent en premier, même si une autre a une meilleure note.
    const e = options.envelope
    const exact = (c: PlanCandidate) => (c.outer.width === e.width && c.outer.depth === e.depth) || (c.outer.width === e.depth && c.outer.depth === e.width)
    valid = [...valid.filter(exact), ...valid.filter((c) => !exact(c))]
  }
  const rejected = best.filter((c) => !c.valid).sort((a, b) => rawScore(b) - rawScore(a))
  const picked = [...valid.slice(0, options.maxValid ?? 4), ...rejected.slice(0, options.maxRejected ?? 2)]
  picked.forEach((c, i) => {
    c.id = `v${i + 1}`
    c.label = `Variante ${String.fromCharCode(65 + i)}`
  })

  // Programme qui ne tient pas dans l'emprise : on chiffre le manque au lieu de laisser une liste de rejets sans explication.
  const diagnostics: string[] = []
  if (options.envelope && valid.length === 0) {
    const net = usable.reduce((s, r) => s + mm(r.length) * mm(r.width), 0) / 1e6
    const envArea = (options.envelope.width * options.envelope.depth) / 1e6
    const onlyEnvelope = best.filter((c) => c.issues.filter((i) => i.severity === 'blocking').every((i) => i.code === 'ROOM_OUTSIDE_ENVELOPE'))
    const f1 = (n: number) => new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(n)
    if (onlyEnvelope.length > 0) {
      const smallest = onlyEnvelope.reduce((a, c) => (c.outer.width * c.outer.depth < a.outer.width * a.outer.depth ? c : a))
      const a = (smallest.outer.width * smallest.outer.depth) / 1e6
      diagnostics.push(`Le programme ne tient pas dans l’emprise ${mFmt(options.envelope.width)} × ${mFmt(options.envelope.depth)} m (${f1(envArea)} m²) : la plus petite variante sans autre défaut mesure ${mFmt(smallest.outer.width)} × ${mFmt(smallest.outer.depth)} m hors tout (${f1(a)} m²), soit environ ${f1(a - envArea)} m² de plus. Surface nette des pièces : ${f1(net)} m².`)
      diagnostics.push('Pour tenir dans cette emprise : agrandir l’emprise, réduire des pièces ou en retirer, ou supprimer le couloir du programme.')
    } else {
      diagnostics.push(`Aucune variante valide dans l’emprise ${mFmt(options.envelope.width)} × ${mFmt(options.envelope.depth)} m (${f1(envArea)} m²). Surface nette des pièces : ${f1(net)} m² ; murs et circulation demandent en général 15 à 25 % de plus. Lisez les alertes de chaque variante.`)
    }
  }
  return { candidates: picked, skipped, hypotheses, diagnostics, engine: PLAN_ENGINE_VERSION }
}