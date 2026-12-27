/**
 * Quantités d'ouvrage tirées d'un plan (étape Plan → Métré → Devis).
 *
 * Module pur : à partir du PlanDocument, il calcule les quantités NETTES par ouvrage (sols, plafonds, plinthes, maçonnerie,
 * enduits, peinture, menuiseries, linteaux, emprise). Ce sont des QUANTITÉS D'OUVRAGE : les pertes de matériaux ne sont pas
 * ajoutées ici, elles sont appliquées par les recettes des ouvrages au moment du devis (sinon elles seraient comptées deux fois).
 * Les surfaces de murs par pièce viennent de computeMetrics : c'est la même règle que le métré affiché dans l'éditeur et que
 * le calcul du serveur.
 *
 * Ce sont des ESTIMATIONS d'avant-projet, à faire valider : ni structure, ni fondations, ni ferraillage.
 */
import { computeMetrics, wallLength, type Pt, type PlanDocument, type PlanOpening } from './plan'
import { roomKindOf } from './planGenerator'

export type QuantityUnit = 'm' | 'm2' | 'm3' | 'u'
export type QuantityGroup = 'sols' | 'murs' | 'finitions' | 'menuiseries' | 'structure'

export const QUANTITY_GROUP_LABEL: Record<QuantityGroup, string> = {
  sols: 'Sols et plafonds',
  murs: 'Maçonnerie',
  finitions: 'Enduits et peinture',
  menuiseries: 'Menuiseries',
  structure: 'Emprise et structure (estimation)',
}

export interface QuantityLine {
  /** Clé stable : sert à retrouver la ligne de métré déjà envoyée (jamais deux fois la même quantité). */
  key: string
  label: string
  group: QuantityGroup
  unit: QuantityUnit
  /** Quantité nette, arrondie à 0,01. */
  quantity: number
  /** Comment la quantité est calculée, en une phrase. */
  basis: string
}

export interface PlanTakeoff {
  lines: QuantityLine[]
  assumptions: string[]
}

const r2 = (n: number): number => Math.round(n * 100) / 100
const mm2ToM2 = (n: number): number => n / 1_000_000

function pointInPolygon(p: Pt, poly: readonly Pt[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]
    const [xj, yj] = poly[j]
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/** Nombre de pièces (fermées) dont l'ouverture traverse le mur : 1 pour une façade, 2 pour une cloison. */
function roomsTouched(doc: PlanDocument, o: PlanOpening): number {
  const w = doc.walls.find((x) => x.id === o.wallId)
  if (!w) return 0
  const len = wallLength(w)
  if (len === 0) return 0
  const t = o.offset + o.width / 2
  const cx = w.a[0] + ((w.b[0] - w.a[0]) / len) * t
  const cy = w.a[1] + ((w.b[1] - w.a[1]) / len) * t
  const nx = (w.b[1] - w.a[1]) / len
  const ny = -(w.b[0] - w.a[0]) / len
  const d = w.thickness / 2 + 60
  let n = 0
  for (const sign of [1, -1]) {
    const probe: Pt = [cx + nx * d * sign, cy + ny * d * sign]
    if (doc.rooms.some((r) => roomKindOf(r.name) !== 'terrace' && pointInPolygon(probe, r.points))) n++
  }
  return n
}

const fmt = (mm: number): string => (mm / 1000).toFixed(2).replace('.', ',')

/**
 * @param options.upper Niveau d'étage : la cage d'escalier y est une trémie (vide), son sol n'est ni carrelé ni compté dans les plafonds et les plinthes.
 */
export function planTakeoff(doc: PlanDocument, options: { upper?: boolean } = {}): PlanTakeoff {
  const lines: QuantityLine[] = []
  const assumptions: string[] = [
    'Quantités nettes d’ouvrage : les pertes de matériaux sont appliquées par les recettes au devis, pas ici.',
    'Murs mesurés sur leur axe, hauteur = plus grande hauteur de pièce du niveau ; ouvertures déduites une fois par mur.',
    'Estimation d’avant-projet : structure, fondations et ferraillage ne sont pas calculés et sont à faire valider par un professionnel.',
  ]
  if (doc.walls.length === 0 && doc.rooms.length === 0) return { lines, assumptions }

  const add = (key: string, label: string, group: QuantityGroup, unit: QuantityUnit, quantity: number, basis: string) => {
    if (quantity > 0) lines.push({ key, label, group, unit, quantity: r2(quantity), basis })
  }

  const metrics = computeMetrics(doc)
  const H = doc.rooms.length > 0 ? Math.max(...doc.rooms.map((r) => r.height)) : 2800
  const closed = doc.rooms.filter((r) => roomKindOf(r.name) !== 'terrace')
  const closedIds = new Set(closed.map((r) => r.id))
  const roomM = metrics.rooms.filter((r) => closedIds.has(r.id))
  // Sol, plafond et plinthes : sans la trémie de l'escalier à l'étage.
  const voidIds = new Set(options.upper ? doc.rooms.filter((r) => roomKindOf(r.name) === 'stairs').map((r) => r.id) : [])
  const floorRooms = roomM.filter((r) => !voidIds.has(r.id))

  // --- Sols et plafonds
  const floorM2 = floorRooms.reduce((s, r) => s + r.areaM2, 0)
  const wetM2 = closed.filter((r) => ['kitchen', 'bath', 'wc', 'laundry'].includes(roomKindOf(r.name))).reduce((s, r) => s + (metrics.rooms.find((m) => m.id === r.id)?.areaM2 ?? 0), 0)
  const terraceM2 = metrics.rooms.filter((r) => !closedIds.has(r.id)).reduce((s, r) => s + r.areaM2, 0)
  add('sol_interieur', 'Sol des pièces fermées', 'sols', 'm2', floorM2, 'Somme des surfaces nettes des pièces, murs exclus')
  add('sol_pieces_eau', 'Sol des pièces d’eau et cuisine', 'sols', 'm2', wetM2, 'Cuisine, salle de bain, WC, buanderie')
  add('sol_terrasse', 'Sol des terrasses', 'sols', 'm2', terraceM2, 'Pièces de type terrasse, véranda ou balcon')
  add('plafond', 'Plafonds', 'sols', 'm2', floorM2, 'Égal au sol des pièces fermées')
  // Plinthes : périmètre des pièces moins les largeurs de portes qui y débouchent
  const perim = floorRooms.reduce((s, r) => s + r.perimeterM, 0)
  const doorsMm = doc.openings.filter((o) => o.kind !== 'window').reduce((s, o) => s + o.width * roomsTouched(doc, o), 0)
  add('plinthes', 'Plinthes', 'sols', 'm', perim - doorsMm / 1000, 'Périmètre des pièces fermées moins la largeur des portes')

  // --- Maçonnerie : longueur d'axe × hauteur, moins les ouvertures percées dans le mur
  const openingArea = (o: PlanOpening): number => Math.max(0, Math.min(o.sill + o.height, H) - o.sill) * o.width
  let extArea = 0, intArea = 0, extVol = 0, intVol = 0
  for (const w of doc.walls) {
    const holes = doc.openings.filter((o) => o.wallId === w.id).reduce((s, o) => s + openingArea(o), 0)
    const net = Math.max(0, wallLength(w) * H - holes)
    if (w.kind === 'exterior') { extArea += net; extVol += net * w.thickness } else { intArea += net; intVol += net * w.thickness }
  }
  add('maconnerie_ext_m2', 'Maçonnerie des murs extérieurs (surface)', 'murs', 'm2', mm2ToM2(extArea), 'Longueur d’axe × hauteur − ouvertures')
  add('maconnerie_ext_m3', 'Maçonnerie des murs extérieurs (volume)', 'murs', 'm3', extVol / 1e9, 'Surface nette × épaisseur de chaque mur')
  add('maconnerie_int_m2', 'Cloisons et murs intérieurs (surface)', 'murs', 'm2', mm2ToM2(intArea), 'Longueur d’axe × hauteur − ouvertures')
  add('maconnerie_int_m3', 'Cloisons et murs intérieurs (volume)', 'murs', 'm3', intVol / 1e9, 'Surface nette × épaisseur de chaque mur')

  // --- Enduits et peinture
  const wallsIn = roomM.reduce((s, r) => s + r.wallNetM2, 0)
  add('enduit_interieur', 'Enduit intérieur des murs', 'finitions', 'm2', wallsIn, 'Murs de chaque pièce fermée (périmètre × hauteur − ouvertures), même règle que le métré du plan')
  add('enduit_exterieur', 'Enduit extérieur des façades', 'finitions', 'm2', mm2ToM2(extArea), 'Murs extérieurs mesurés sur l’axe, ouvertures déduites')
  add('peinture_murs', 'Peinture des murs intérieurs', 'finitions', 'm2', wallsIn, 'Égale à l’enduit intérieur')
  add('peinture_plafonds', 'Peinture des plafonds', 'finitions', 'm2', floorM2, 'Égale au plafond')

  // --- Menuiseries : une ligne par type et par dimension
  const groups = new Map<string, { kind: string; w: number; h: number; n: number }>()
  for (const o of doc.openings) {
    const k = `${o.kind}:${o.width}x${o.height}`
    const g = groups.get(k)
    if (g) g.n++
    else groups.set(k, { kind: o.kind, w: o.width, h: o.height, n: 1 })
  }
  const kindLabel: Record<string, string> = { door: 'Porte', window: 'Fenêtre', other: 'Passage' }
  for (const [k, g] of [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    add(`menuiserie:${k}`, `${kindLabel[g.kind] ?? 'Ouverture'} ${fmt(g.w)} × ${fmt(g.h)} m`, 'menuiseries', 'u', g.n, 'Nombre d’ouvertures de cette dimension posées sur le plan')
  }
  add('linteaux', 'Linteaux', 'menuiseries', 'm', doc.openings.reduce((s, o) => s + o.width + 400, 0) / 1000, 'Largeur de chaque ouverture + 0,20 m d’appui de chaque côté')

  // --- Emprise (rectangle englobant, murs compris)
  if (doc.walls.length > 0) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
    for (const w of doc.walls) { const h = w.thickness / 2; for (const p of [w.a, w.b]) { x0 = Math.min(x0, p[0] - h); x1 = Math.max(x1, p[0] + h); y0 = Math.min(y0, p[1] - h); y1 = Math.max(y1, p[1] + h) } }
    add('emprise', 'Emprise hors tout (rectangle englobant)', 'structure', 'm2', mm2ToM2((x1 - x0) * (y1 - y0)), 'Largeur × profondeur hors murs : base d’une dalle ou d’une toiture, à affiner')
    assumptions.push('L’emprise est le rectangle englobant : pour un plan non rectangulaire, elle dépasse la surface réellement bâtie.')
  }
  return { lines, assumptions }
}