/**
 * Maison R+1 COORDONNÉE : le rez-de-chaussée et l'étage sont conçus ensemble.
 *
 * Ce que les deux niveaux ont en commun (ce que le moteur de variantes, niveau par niveau, ne peut pas garantir) :
 *   - la même emprise (bloc principal W × D hors tout) ;
 *   - le même couloir (couloir au rez-de-chaussée, palier à l'étage), aux mêmes coordonnées, et les mêmes profondeurs de bandes jour / nuit,
 *     donc les mêmes murs de façade et de couloir l'un au-dessus de l'autre ;
 *   - la même cage d'escalier en U (2,40 × 2,70 m), au même endroit, côté couloir : elle s'ouvre sur le couloir en bas comme en haut ;
 *   - des fenêtres dont les axes sont alignés d'un niveau à l'autre (trame de 60 cm, puis axes du rez-de-chaussée repris à l'étage) ;
 *   - un balcon marqué comme tel (terrasse en saillie, garde-corps) au lieu d'une pièce fermée dans le bâtiment.
 *
 * Les surfaces saisies sont ajustées par un facteur (indiqué) pour que les deux niveaux tiennent dans la même emprise. Ce module ne
 * calcule ni la structure ni les marches : il place une cage d'escalier réservée, à faire dimensionner par un professionnel.
 *
 * Logique pure, déterministe, en millimètres.
 */
import { AUTO_GAP, type PlanDocument, type SourceRoom } from './plan'
import {
  analyseLayout, DEFAULT_PROFILE, PLAN_ENGINE_VERSION, roomKindOf, transformsIn,
  type Layout, type Placed, type PlanCandidate, type PlanIssue, type RoomKind, type RuleProfile,
} from './planGenerator'

/** Cage d'escalier en U : largeur et profondeur (mm). 16 marches de 18,7 cm pour 3 m de hauteur, deux volées de 1,10 m. */
export const STAIR_WIDTH = 2400
export const STAIR_DEPTH = 2700
const BALCONY_DEPTH = 1500
const WINDOW_MODULE = 600
const G = AUTO_GAP
const MIN_COLUMN = 1100

export interface HouseOptions {
  /**
   * La première terrasse de chaque programme devient un balcon en saillie sur la façade sud (par défaut). À false, les terrasses ne sont pas reprises :
   * le moteur ne range jamais une terrasse comme une pièce fermée au milieu du bâtiment.
   */
  balcony?: boolean
  profile?: RuleProfile
  maxResults?: number
}

export interface HousePair {
  id: string
  label: string
  /** Note sur 100 : moyenne des deux niveaux, pondérée par l'alignement des fenêtres. */
  score: number
  /** Part des fenêtres de l'étage dont l'axe est celui d'une fenêtre du rez-de-chaussée (0 à 1). */
  alignment: number
  ground: PlanCandidate
  upper: PlanCandidate
  /** Emprise commune hors tout du bloc principal (murs compris), mm. */
  footprint: { width: number; depth: number }
  /** Facteur moyen appliqué aux surfaces saisies (1 = inchangées) pour chaque niveau. */
  scale: { ground: number; upper: number }
}

export interface HouseResult {
  pairs: HousePair[]
  diagnostics: string[]
  hypotheses: string[]
  engine: string
}

interface Col { rooms: SourceRoom[]; stacked: boolean }

interface LevelSetup {
  level: 'ground' | 'upper'
  /** Colonnes de la bande jour, sans la colonne de l'escalier (toujours la première). */
  dayCols: Col[]
  /** Deux ordres possibles pour la bande nuit. */
  nightOrders: Col[][]
  wcRoom: SourceRoom | null
  spine: SourceRoom
  rear: SourceRoom
  stair: SourceRoom
  balcony: SourceRoom | null
  dayArea: number
  nightArea: number
}

const mm = (m: number): number => Math.round(m * 1000)
const kindOf = (r: SourceRoom): RoomKind => roomKindOf(r.name)
const areaOf = (r: SourceRoom): number => mm(r.length) * mm(r.width)
const sum = (list: readonly SourceRoom[]): number => list.reduce((t, r) => t + areaOf(r), 0)

function prepare(source: readonly SourceRoom[], level: 'ground' | 'upper', options: HouseOptions): LevelSetup | null {
  const height = Math.max(...source.map((r) => r.height), 2.8)
  const usable = source.filter((r) => mm(r.length) >= 1000 && mm(r.width) >= 1000 && r.id !== '' && kindOf(r) !== 'stairs')
  const corridor = usable.find((r) => kindOf(r) === 'corridor') ?? null
  const pool = usable.filter((r) => r !== corridor)
  const pop = (k: RoomKind): SourceRoom | null => { const i = pool.findIndex((r) => kindOf(r) === k); return i < 0 ? null : pool.splice(i, 1)[0] }

  // Une terrasse n'est jamais une pièce fermée du bâtiment : balcon en saillie, ou non reprise.
  let balcony: SourceRoom | null = pop('terrace')
  if (options.balcony === false) balcony = null
  for (let t = pool.findIndex((r) => kindOf(r) === 'terrace'); t >= 0; t = pool.findIndex((r) => kindOf(r) === 'terrace')) pool.splice(t, 1) // terrasses supplémentaires : non reprises
  const entry = pop('entry')
  const kitchen = pop('kitchen')
  const living = pop('living')
  const wcIndex = pool.findIndex((r) => kindOf(r) === 'wc' && Math.min(mm(r.length), mm(r.width)) <= 1400 && Math.max(mm(r.length), mm(r.width)) <= 2600)
  const wcRoom = wcIndex < 0 ? null : pool.splice(wcIndex, 1)[0]
  const laundry = pop('laundry')
  const night = pool.filter((r) => ['bedroom', 'bath', 'wc'].includes(kindOf(r)))
  const otherDay = pool.filter((r) => !night.includes(r))
  if (night.length === 0) return null

  // Pièce derrière l'escalier (côté façade) : l'entrée au rez-de-chaussée, une pièce de service à l'étage.
  const rearName = level === 'ground' ? 'Entrée' : 'Rangement'
  const rear: SourceRoom = level === 'ground'
    ? entry ?? { id: 'entree-auto', name: 'Entrée', length: 1, width: 1, height }
    : laundry ?? { id: 'rangement-auto', name: rearName, length: 1, width: 1, height }
  const dayCols: Col[] = []
  if (level === 'upper' && entry) dayCols.push({ rooms: [entry], stacked: false })
  if (living) dayCols.push({ rooms: [living], stacked: false })
  if (kitchen) dayCols.push(laundry && level === 'ground' ? { rooms: [kitchen, laundry], stacked: true } : { rooms: [kitchen], stacked: false })
  else if (laundry && level === 'ground') dayCols.push({ rooms: [laundry], stacked: false })
  for (const r of otherDay) dayCols.push({ rooms: [r], stacked: false })

  let beds = night.filter((r) => kindOf(r) === 'bedroom').sort((a, b) => areaOf(b) - areaOf(a))
  const baths = night.filter((r) => kindOf(r) === 'bath')
  const wcs = night.filter((r) => kindOf(r) === 'wc')
  // Équilibre jour / nuit : des chambres passent côté jour quand la nuit pèse beaucoup plus (même règle que le moteur de variantes).
  const stairArea = STAIR_WIDTH * (STAIR_DEPTH + 1500)
  let dayArea = dayCols.reduce((t, c) => t + sum(c.rooms), 0) + stairArea
  let nightArea = sum(beds) + sum(baths) + sum(wcs)
  while (beds.length > 1 && nightArea > dayArea * 1.25) {
    let pick = -1, gap = Math.abs(nightArea - dayArea)
    for (let i = 1; i < beds.length; i++) {
      const g = Math.abs(nightArea - areaOf(beds[i]) - (dayArea + areaOf(beds[i])))
      if (g < gap) { gap = g; pick = i }
    }
    if (pick < 0) break
    const [moved] = beds.splice(pick, 1)
    dayCols.push({ rooms: [moved], stacked: false })
    nightArea -= areaOf(moved); dayArea += areaOf(moved)
  }
  beds = [...beds]
  const one = (r: SourceRoom): Col => ({ rooms: [r], stacked: false })
  const nightOrders: Col[][] = [[...beds, ...baths, ...wcs].map(one), [...beds.slice(0, 1), ...baths, ...beds.slice(1), ...wcs].map(one)]

  return {
    level, dayCols, nightOrders, wcRoom,
    spine: corridor ?? { id: level === 'ground' ? 'couloir-auto' : 'palier-auto', name: level === 'ground' ? 'Couloir' : 'Palier', length: 1, width: 1, height },
    rear,
    stair: { id: 'escalier-auto', name: 'Escalier', length: STAIR_WIDTH / 1000, width: STAIR_DEPTH / 1000, height },
    balcony, dayArea, nightArea,
  }
}

const widthAt = (c: Col, h: number, k: number): number => {
  const a = c.rooms.reduce((t, r) => t + areaOf(r), 0) * k
  const w = Math.ceil(a / (c.stacked ? h - G : h))
  return c.stacked ? w : Math.max(w, MIN_COLUMN)
}
const bandAt = (cols: readonly Col[], h: number, k: number): number => (cols.length === 0 ? 0 : cols.reduce((t, c) => t + widthAt(c, h, k), 0) + (cols.length - 1) * G)

/** Facteur de surface k tel que la bande remplit exactement la largeur donnée ; null si impossible dans [0,6 ; 3]. */
function solveScale(cols: readonly Col[], h: number, width: number): number | null {
  if (cols.length === 0) return 1
  let lo = 0.6, hi = 3
  if (bandAt(cols, h, hi) < width || bandAt(cols, h, lo) > width) return null
  for (let i = 0; i < 28; i++) { const mid = (lo + hi) / 2; if (bandAt(cols, h, mid) <= width) lo = mid; else hi = mid }
  return lo
}

interface Params { W: number; hN: number; hS: number; CW: number }
interface LevelBuild { placed: Placed[]; kN: number; kS: number; cost: number }

function build(setup: LevelSetup, nightCols: Col[], p: Params): LevelBuild | null {
  const { W, hN, hS, CW } = p
  const restW = W - STAIR_WIDTH - G
  const kN = solveScale(setup.dayCols, hN, restW)
  const kS = solveScale(nightCols, hS, W)
  if (kN === null || kS === null) return null
  if (Math.min(kN, kS) < 0.9 || Math.max(kN, kS) > 1.8 || Math.abs(kN - kS) > 0.5) return null

  const dRear = hN - G - STAIR_DEPTH
  if (dRear < 1000) return null
  const placed: Placed[] = []
  const yCorridor = hN + G
  const yNight = yCorridor + CW + G
  // Colonne de l'escalier, toujours à l'ouest : pièce de façade derrière, cage d'escalier côté couloir.
  placed.push({ r: setup.rear, x: 0, y: 0, w: STAIR_WIDTH, h: dRear }, { r: setup.stair, x: 0, y: hN - STAIR_DEPTH, w: STAIR_WIDTH, h: STAIR_DEPTH })

  const lay = (cols: Col[], x0: number, total: number, y0: number, h: number, k: number) => {
    if (cols.length === 0) return true
    const widths = cols.map((c) => widthAt(c, h, k))
    const rest = total - (widths.reduce((t, v) => t + v, 0) + (cols.length - 1) * G)
    widths[widths.indexOf(Math.max(...widths))] += rest
    let x = x0
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i], w = widths[i]
      if (!c.stacked) placed.push({ r: c.rooms[0], x, y: y0, w, h })
      else {
        const dR = Math.round((areaOf(c.rooms[0]) * k) / w), dF = h - G - dR
        if (dR < 900 || dF < 800) return false
        placed.push({ r: c.rooms[0], x, y: y0, w, h: dR }, { r: c.rooms[1], x, y: y0 + dR + G, w, h: dF })
      }
      x += w + G
    }
    return true
  }
  if (!lay(setup.dayCols, STAIR_WIDTH + G, restW, 0, hN, kN)) return null
  if (!lay(nightCols, 0, W, yNight, hS, kS)) return null

  // Bande du couloir : couloir à l'ouest (il touche toute la cage d'escalier), WC à l'est.
  if (setup.wcRoom) {
    const wcW = Math.ceil(areaOf(setup.wcRoom) / CW)
    if (W - wcW - G < STAIR_WIDTH + 1500) return null
    placed.push({ r: setup.spine, x: 0, y: yCorridor, w: W - wcW - G, h: CW }, { r: setup.wcRoom, x: W - wcW, y: yCorridor, w: wcW, h: CW })
  } else placed.push({ r: setup.spine, x: 0, y: yCorridor, w: W, h: CW })

  // Balcon : en saillie sur la façade sud, contre la première chambre de la bande nuit.
  if (setup.balcony) {
    const host = placed.find((q) => q.r === nightCols[0]?.rooms[0])
    if (host && host.w >= 1800) {
      const bw = Math.min(host.w, Math.max(1800, Math.ceil(areaOf(setup.balcony) / BALCONY_DEPTH)))
      placed.push({ r: setup.balcony, x: host.x, y: yNight + hS + G, w: bw, h: BALCONY_DEPTH })
    }
  }

  let aspect = 0, n = 0
  for (const q of placed) {
    const kd = kindOf(q.r)
    if (q.r === setup.spine || q.r === setup.stair || kd === 'terrace') continue
    const a = Math.max(q.w, q.h) / Math.min(q.w, q.h)
    if (a > (kd === 'laundry' ? 4.5 : 3.2)) return null
    aspect += Math.abs(Math.log(a / 1.3)); n++
  }
  return { placed, kN, kS, cost: aspect / Math.max(1, n) + Math.abs(Math.log(kN)) + Math.abs(Math.log(kS)) + Math.abs(Math.log(kN / kS)) }
}

const axesOf = (doc: PlanDocument): Array<{ horizontal: boolean; at: number; center: number }> => {
  const walls = new Map(doc.walls.map((w) => [w.id, w]))
  const out: Array<{ horizontal: boolean; at: number; center: number }> = []
  for (const o of doc.openings) {
    if (o.kind !== 'window') continue
    const w = walls.get(o.wallId)
    if (!w) continue
    const horizontal = w.a[1] === w.b[1]
    const a0 = horizontal ? w.a[0] : w.a[1]
    const forward = (horizontal ? w.b[0] - w.a[0] : w.b[1] - w.a[1]) >= 0
    const start = forward ? a0 + o.offset : a0 - o.offset - o.width
    out.push({ horizontal, at: horizontal ? w.a[1] : w.a[0], center: start + o.width / 2 })
  }
  return out
}

/** Part des fenêtres de l'étage dont l'axe est celui d'une fenêtre du rez-de-chaussée, sur la même ligne de façade. */
function alignmentOf(ground: PlanDocument, upper: PlanDocument): number {
  const g = axesOf(ground), u = axesOf(upper)
  if (u.length === 0) return 1
  const hit = u.filter((a) => g.some((b) => b.horizontal === a.horizontal && b.at === a.at && Math.abs(b.center - a.center) <= 30)).length
  return hit / u.length
}

/**
 * Génère des couples de plans (rez-de-chaussée + étage) coordonnés : même emprise, même cage d'escalier, même couloir, fenêtres alignées.
 * Les couples valides (aucun des deux niveaux ne viole une contrainte dure) sont classés par note ; sinon `diagnostics` explique pourquoi.
 */
export function generateHousePlans(ground: readonly SourceRoom[], upper: readonly SourceRoom[], options: HouseOptions = {}): HouseResult {
  const profile = options.profile ?? DEFAULT_PROFILE
  const hypotheses = [
    `Cage d’escalier en U de ${(STAIR_WIDTH / 1000).toFixed(2).replace('.', ',')} × ${(STAIR_DEPTH / 1000).toFixed(2).replace('.', ',')} m au même endroit aux deux niveaux, ouverte sur le couloir : à faire dimensionner (marches, trémie, garde-corps) par un professionnel.`,
    'Les deux niveaux ont la même emprise hors tout : les surfaces saisies sont ajustées par un facteur (indiqué dans chaque niveau), dans la même proportion pour toutes les pièces.',
    'Les murs de façade et de couloir sont superposés ; les cloisons entre pièces peuvent différer d’un niveau à l’autre : la descente de charges n’est pas vérifiée.',
    `Fenêtres posées sur une trame de ${WINDOW_MODULE / 10} cm ; à l’étage, les axes du rez-de-chaussée sont repris quand la façade le permet.`,
    'Le nord est supposé en haut du plan ; la lumière n’est pas évaluée selon le soleil.',
  ]
  const terraces = [...ground, ...upper].filter((r) => kindOf(r) === 'terrace').length
  if (terraces > 0) hypotheses.push(options.balcony === false ? 'Terrasses du programme non reprises (balcon désactivé).' : 'La première terrasse de chaque niveau devient un balcon en saillie sur la façade sud ; les terrasses supplémentaires ne sont pas reprises.')
  const gs = prepare(ground, 'ground', options)
  const us = prepare(upper, 'upper', options)
  if (!gs || !us) {
    return { pairs: [], diagnostics: [`Chaque niveau doit contenir au moins une chambre ou une salle de bain (${!gs ? 'le rez-de-chaussée n’en a pas' : 'l’étage n’en a pas'}) pour organiser une bande « nuit » le long du couloir.`], hypotheses, engine: PLAN_ENGINE_VERSION }
  }
  const height = Math.max(...[...ground, ...upper].map((r) => r.height), 2.8)
  void height

  const CW = Math.max(1100, profile.corridorMinWidth, ...[gs, us].map((s) => (s.wcRoom ? Math.min(mm(s.wcRoom.length), mm(s.wcRoom.width)) : 0)))

  // --- Recherche : emprise commune (W, hN, hS) et ordre de la bande nuit, filtrée par la qualité des deux niveaux.
  interface Trial { p: Params; g: LevelBuild; u: LevelBuild; cost: number }
  const trials: Trial[] = []
  for (let W = 9000; W <= 14500; W += 250) {
    for (let hN = 3600; hN <= 6000; hN += 200) {
      for (let hS = 3000; hS <= 6000; hS += 200) {
        const p: Params = { W, hN, hS, CW }
        for (let oi = 0; oi < 2; oi++) {
          const g = build(gs, gs.nightOrders[Math.min(oi, gs.nightOrders.length - 1)], p)
          if (!g) continue
          const u = build(us, us.nightOrders[Math.min(oi, us.nightOrders.length - 1)], p)
          if (!u) continue
          const D = hN + hS + 2 * G + CW
          trials.push({ p, g, u, cost: g.cost + u.cost + Math.abs(Math.log(W / D / 1.25)) })
        }
      }
    }
  }
  trials.sort((a, b) => a.cost - b.cost)
  const picked: Trial[] = []
  for (const t of trials) {
    if (picked.some((q) => Math.abs(q.p.W - t.p.W) < 600 && Math.abs(q.p.hN - t.p.hN) < 500)) continue
    picked.push(t)
    if (picked.length >= 14) break
  }

  // --- Analyse des deux niveaux sous la même symétrie, le même cadre et la même trame de fenêtres.
  const results: HousePair[] = []
  for (const t of picked) {
    const D = t.p.hN + t.p.hS + 2 * G + CW
    const gT = transformsIn(t.g.placed, t.p.W, D)
    const uT = transformsIn(t.u.placed, t.p.W, D)
    let best: HousePair | null = null
    for (let i = 0; i < gT.length; i++) {
      const g = analyseLayout({ placed: gT[i], mode: 'couloir', scaled: (t.g.kN + t.g.kS) / 2 }, { profile, windowModule: WINDOW_MODULE, stairsModeled: true })
      if (!g || !g.valid) continue
      const u = analyseLayout({ placed: uT[i], mode: 'couloir', scaled: (t.u.kN + t.u.kS) / 2 }, { profile, windowModule: WINDOW_MODULE, upperLevel: true, stairsModeled: true, alignWith: axesOf(g.doc) })
      if (!u || !u.valid) continue
      const alignment = alignmentOf(g.doc, u.doc)
      const score = Math.round(((g.score + u.score) / 2) * 0.95 + alignment * 5)
      if (best === null || score > best.score) {
        best = {
          id: '', label: '', score, alignment, ground: g, upper: u,
          footprint: { width: t.p.W + 2 * G, depth: D + 2 * G },
          scale: { ground: (t.g.kN + t.g.kS) / 2, upper: (t.u.kN + t.u.kS) / 2 },
        }
      }
    }
    if (best) results.push(best)
  }
  results.sort((a, b) => b.score - a.score || b.alignment - a.alignment)
  const pairs = results.slice(0, options.maxResults ?? 4)
  pairs.forEach((p, i) => {
    p.id = `m${i + 1}`
    p.label = `Maison ${String.fromCharCode(65 + i)}`
    p.ground.id = `${p.id}-rdc`; p.ground.label = `${p.label}, rez-de-chaussée`
    p.upper.id = `${p.id}-etage`; p.upper.label = `${p.label}, étage`
  })

  const diagnostics: string[] = []
  if (pairs.length === 0) {
    const g = sum(ground) / 1e6, u = sum(upper) / 1e6
    const f1 = (n: number) => new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(n)
    diagnostics.push(`Aucune emprise commune ne convient aux deux programmes (rez-de-chaussée ${f1(g)} m², étage ${f1(u)} m² nets).`)
    if (Math.max(g, u) / Math.max(1, Math.min(g, u)) > 1.6) diagnostics.push('Les deux niveaux ont des surfaces très différentes : pour une même emprise, il faut ajouter des pièces au niveau le plus petit ou en retirer à l’autre.')
    diagnostics.push('Vérifiez que chaque niveau a au moins une chambre ou une salle de bain, un séjour ou une cuisine, et des dimensions réalistes.')
  }
  return { pairs, diagnostics, hypotheses, engine: PLAN_ENGINE_VERSION }
}

export type { Layout, PlanIssue }