/**
 * Dessin 2D À L'ÉCHELLE d'un plan, en SVG autonome (vectoriel : net à tout zoom, imprimable en PDF depuis le navigateur).
 *
 * Contenu : murs (extérieurs plus foncés), ouvertures avec arc de débattement, mobilier indicatif, nom + surface nette +
 * dimensions intérieures de chaque pièce, chaînes de cotes extérieures (axes des murs) + cote hors tout en haut et à gauche,
 * flèche du nord (supposé), échelle graphique, cartouche (projet, niveau, date, surfaces, statut).
 *
 * Logique pure, sans React ni DOM. Le SVG est construit en millimètres de PAPIER : 1 unité = 1 mm sur la feuille, donc
 * « Échelle 1:50 » est exacte à l'impression en taille réelle. Les noms saisis par l'utilisateur sont échappés.
 */
import { computeMetrics, wallLength, type PlanDocument, type PlanOpening, type PlanWall } from './plan'
import { buildFurniture, rectOfRoom, type FurnitureItem } from './planFurniture'
import { PLAN_ENGINE_VERSION, swingBox } from './planGenerator'

export type PaperSize = 'A4' | 'A3'
export const PAPER_MM: Record<PaperSize, { w: number; h: number }> = { A4: { w: 297, h: 210 }, A3: { w: 420, h: 297 } }
/** Échelles usuelles (1:N) : le dessin prend la plus grande qui tient sur la feuille. */
export const SCALES = [20, 25, 50, 75, 100, 125, 150, 200, 250, 500, 1000] as const

export interface DrawingOptions {
  title: string
  level: string
  /** Date affichée dans le cartouche, déjà formatée (le module ne lit pas l'horloge : sortie reproductible). */
  date: string
  paper?: PaperSize
  furniture?: boolean
  dimensions?: boolean
  /** Mention de statut du cartouche (par défaut : brouillon non validé). */
  status?: string
}

export interface DrawingResult {
  svg: string
  scale: number
  paper: PaperSize
  /** Hors tout (murs compris) en mm. */
  outer: { width: number; depth: number }
  habitableM2: number
}

export const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const f = (n: number): string => String(Math.round(n * 1000) / 1000)
const m2 = (mm: number): string => (mm / 1000).toFixed(2).replace('.', ',')
const nfArea = (n: number): string => n.toFixed(2).replace('.', ',')

const INK = '#12233B'
const WALL_EXT = '#12233B'
const WALL_INT = '#3A4658'
const THIN = '#5B6677'

interface Frame { minX: number; minY: number; maxX: number; maxY: number }

function outerFrame(doc: PlanDocument): Frame {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (const w of doc.walls) {
    const h = w.thickness / 2
    for (const p of [w.a, w.b]) { minX = Math.min(minX, p[0] - h); maxX = Math.max(maxX, p[0] + h); minY = Math.min(minY, p[1] - h); maxY = Math.max(maxY, p[1] + h) }
  }
  for (const r of doc.rooms) for (const p of r.points) { minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]); minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]) }
  return { minX, minY, maxX, maxY }
}

/** Positions (en mm) des axes de murs verticaux (ou horizontaux) qui atteignent le bord haut (ou gauche) du bâtiment. */
function chainPoints(doc: PlanDocument, fr: Frame, axis: 'x' | 'y'): number[] {
  const tol = 150
  const pts = new Set<number>([axis === 'x' ? fr.minX : fr.minY, axis === 'x' ? fr.maxX : fr.maxY])
  for (const w of doc.walls) {
    if (w.kind !== 'interior') continue
    const vertical = w.a[0] === w.b[0]
    const horizontal = w.a[1] === w.b[1]
    if (axis === 'x' && vertical && Math.min(w.a[1], w.b[1]) - w.thickness / 2 <= fr.minY + tol) pts.add(w.a[0])
    if (axis === 'y' && horizontal && Math.min(w.a[0], w.b[0]) - w.thickness / 2 <= fr.minX + tol) pts.add(w.a[1])
  }
  const sorted = [...pts].sort((a, b) => a - b)
  return sorted.filter((v, i) => i === 0 || v - sorted[i - 1] > 5)
}

function openingSvg(w: PlanWall, o: PlanOpening, u: number): string {
  const angle = (Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]) * 180) / Math.PI
  const t = w.thickness
  const x0 = o.offset
  const x1 = o.offset + o.width
  let s = `<g transform="translate(${f(w.a[0])} ${f(w.a[1])}) rotate(${f(angle)})">`
  s += `<rect x="${f(x0)}" y="${f(-t / 2 - 2)}" width="${f(o.width)}" height="${f(t + 4)}" fill="#fff"/>`
  if (o.kind === 'door') {
    s += `<line x1="${f(x0)}" y1="0" x2="${f(x0)}" y2="${f(-o.width)}" stroke="${INK}" stroke-width="${f(0.35 * u)}"/>`
    s += `<path d="M ${f(x0)} ${f(-o.width)} A ${f(o.width)} ${f(o.width)} 0 0 1 ${f(x1)} 0" fill="none" stroke="${THIN}" stroke-width="${f(0.18 * u)}"/>`
    s += `<line x1="${f(x0)}" y1="${f(-t / 2)}" x2="${f(x0)}" y2="${f(t / 2)}" stroke="${INK}" stroke-width="${f(0.25 * u)}"/><line x1="${f(x1)}" y1="${f(-t / 2)}" x2="${f(x1)}" y2="${f(t / 2)}" stroke="${INK}" stroke-width="${f(0.25 * u)}"/>`
  } else if (o.kind === 'window') {
    s += `<rect x="${f(x0)}" y="${f(-t / 2)}" width="${f(o.width)}" height="${f(t)}" fill="#fff" stroke="${INK}" stroke-width="${f(0.25 * u)}"/>`
    s += `<line x1="${f(x0)}" y1="${f(-t / 6)}" x2="${f(x1)}" y2="${f(-t / 6)}" stroke="${INK}" stroke-width="${f(0.15 * u)}"/><line x1="${f(x0)}" y1="${f(t / 6)}" x2="${f(x1)}" y2="${f(t / 6)}" stroke="${INK}" stroke-width="${f(0.15 * u)}"/>`
  } else {
    s += `<rect x="${f(x0)}" y="${f(-t / 2)}" width="${f(o.width)}" height="${f(t)}" fill="none" stroke="${THIN}" stroke-width="${f(0.2 * u)}" stroke-dasharray="${f(1.5 * u)} ${f(1 * u)}"/>`
  }
  return s + '</g>'
}

function furnitureSvg(it: FurnitureItem, u: number): string {
  const sw = f(0.18 * u)
  const base = `fill="#fff" stroke="${THIN}" stroke-width="${sw}"`
  const r = (x: number, y: number, w: number, h: number, extra = base) => `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" ${extra}/>`
  const line = (x1: number, y1: number, x2: number, y2: number) => `<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}" stroke="${THIN}" stroke-width="${sw}"/>`
  const { x, y, w, h } = it
  const alongX = it.back === 'N' || it.back === 'S' || it.back === null
  switch (it.kind) {
    case 'bed':
    case 'bed-single': {
      // Tête contre le mur : deux oreillers (un pour le lit simple) du côté du mur, couette en trait.
      const across = alongX ? w : h
      const pillows = it.kind === 'bed' ? 2 : 1
      const pw = (across - 150 * (pillows + 1)) / pillows
      let s = r(x, y, w, h)
      for (let i = 0; i < pillows; i++) {
        const o = 150 + i * (pw + 150)
        if (it.back === 'N') s += r(x + o, y + 100, pw, 350, base)
        else if (it.back === 'S') s += r(x + o, y + h - 450, pw, 350, base)
        else if (it.back === 'W') s += r(x + 100, y + o, 350, pw, base)
        else s += r(x + w - 450, y + o, 350, pw, base)
      }
      return s + (it.back === 'N' ? line(x, y + 700, x + w, y + 700) : it.back === 'S' ? line(x, y + h - 700, x + w, y + h - 700) : it.back === 'W' ? line(x + 700, y, x + 700, y + h) : line(x + w - 700, y, x + w - 700, y + h))
    }
    case 'wardrobe':
      return r(x, y, w, h) + line(x, y, x + w, y + h) + line(x + w, y, x, y + h)
    case 'sofa': {
      const t = Math.min(w, h) * 0.22
      const back = it.back === 'N' ? r(x, y, w, t) : it.back === 'S' ? r(x, y + h - t, w, t) : it.back === 'W' ? r(x, y, t, h) : r(x + w - t, y, t, h)
      return r(x, y, w, h) + back
    }
    case 'table':
      return r(x, y, w, h) + r(x + 150, y + 150, w - 300, h - 300, `fill="none" stroke="${THIN}" stroke-width="${sw}"`)
    case 'counter': {
      const long = Math.max(w, h)
      const cx = x + w / 2, cy = y + h / 2
      const dx = w >= h ? long * 0.28 : 0
      const dy = w >= h ? 0 : long * 0.28
      return r(x, y, w, h) + `<rect x="${f(cx - dx - 250)}" y="${f(cy - dy - 200)}" width="500" height="400" rx="40" fill="none" stroke="${THIN}" stroke-width="${sw}"/>` +
        [-1, 1].map((k) => `<circle cx="${f(cx + k * (dx ? long * 0.2 : 0) + (dx ? 0 : 0))}" cy="${f(cy + k * (dy ? long * 0.2 : 0))}" r="110" fill="none" stroke="${THIN}" stroke-width="${sw}"/>`).join('')
    }
    case 'bath':
      return `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="80" ${base}/><rect x="${f(x + 80)}" y="${f(y + 80)}" width="${f(w - 160)}" height="${f(h - 160)}" rx="180" fill="none" stroke="${THIN}" stroke-width="${sw}"/>`
    case 'shower':
      return r(x, y, w, h) + line(x, y, x + w, y + h) + line(x + w, y, x, y + h) + `<circle cx="${f(x + w / 2)}" cy="${f(y + h / 2)}" r="60" fill="#fff" stroke="${THIN}" stroke-width="${sw}"/>`
    case 'basin':
      return r(x, y, w, h) + `<ellipse cx="${f(x + w / 2)}" cy="${f(y + h / 2)}" rx="${f(w * 0.32)}" ry="${f(h * 0.3)}" fill="none" stroke="${THIN}" stroke-width="${sw}"/>`
    case 'wc': {
      // Réservoir contre le mur, cuvette en ovale devant.
      const tank = Math.min(w, h) < 500 ? 200 : 250
      let s = ''
      if (it.back === 'N') s = r(x, y, w, tank) + `<ellipse cx="${f(x + w / 2)}" cy="${f(y + tank + (h - tank) / 2)}" rx="${f(w * 0.42)}" ry="${f((h - tank) * 0.46)}" fill="#fff" stroke="${THIN}" stroke-width="${sw}"/>`
      else if (it.back === 'S') s = r(x, y + h - tank, w, tank) + `<ellipse cx="${f(x + w / 2)}" cy="${f(y + (h - tank) / 2)}" rx="${f(w * 0.42)}" ry="${f((h - tank) * 0.46)}" fill="#fff" stroke="${THIN}" stroke-width="${sw}"/>`
      else if (it.back === 'W') s = r(x, y, tank, h) + `<ellipse cx="${f(x + tank + (w - tank) / 2)}" cy="${f(y + h / 2)}" rx="${f((w - tank) * 0.46)}" ry="${f(h * 0.42)}" fill="#fff" stroke="${THIN}" stroke-width="${sw}"/>`
      else s = r(x + w - tank, y, tank, h) + `<ellipse cx="${f(x + (w - tank) / 2)}" cy="${f(y + h / 2)}" rx="${f((w - tank) * 0.46)}" ry="${f(h * 0.42)}" fill="#fff" stroke="${THIN}" stroke-width="${sw}"/>`
      return s
    }
    case 'desk':
      return r(x, y, w, h) + r(x + w * 0.35, y + (it.back === 'S' ? -250 : h + 50), w * 0.3, 200, base)
  }
}

/** Cote horizontale (ou verticale si vertical) : trait, repères à 45°, lignes d'attache, valeur en mètres. */
function dimension(from: number, to: number, at: number, fromEdge: number, vertical: boolean, u: number): string {
  const len = Math.abs(to - from)
  if (len < 1) return ''
  const a = Math.min(from, to)
  const b = Math.max(from, to)
  const sw = f(0.15 * u)
  const tick = 1.1 * u
  const label = m2(len)
  const size = 2.1 * u
  const mid = (a + b) / 2
  const showText = len / u >= 6 // trop court pour écrire sur la feuille
  const stroke = `stroke="${INK}" stroke-width="${sw}"`
  if (!vertical) {
    return `<line x1="${f(a)}" y1="${f(fromEdge)}" x2="${f(a)}" y2="${f(at - 0.8 * u)}" ${stroke}/><line x1="${f(b)}" y1="${f(fromEdge)}" x2="${f(b)}" y2="${f(at - 0.8 * u)}" ${stroke}/>` +
      `<line x1="${f(a)}" y1="${f(at)}" x2="${f(b)}" y2="${f(at)}" ${stroke}/>` +
      `<line x1="${f(a - tick / 2)}" y1="${f(at + tick / 2)}" x2="${f(a + tick / 2)}" y2="${f(at - tick / 2)}" ${stroke}/><line x1="${f(b - tick / 2)}" y1="${f(at + tick / 2)}" x2="${f(b + tick / 2)}" y2="${f(at - tick / 2)}" ${stroke}/>` +
      (showText ? `<text x="${f(mid)}" y="${f(at - 0.6 * u)}" font-size="${f(size)}" text-anchor="middle" fill="${INK}">${label}</text>` : '')
  }
  return `<line x1="${f(fromEdge)}" y1="${f(a)}" x2="${f(at - 0.8 * u)}" y2="${f(a)}" ${stroke}/><line x1="${f(fromEdge)}" y1="${f(b)}" x2="${f(at - 0.8 * u)}" y2="${f(b)}" ${stroke}/>` +
    `<line x1="${f(at)}" y1="${f(a)}" x2="${f(at)}" y2="${f(b)}" ${stroke}/>` +
    `<line x1="${f(at - tick / 2)}" y1="${f(a + tick / 2)}" x2="${f(at + tick / 2)}" y2="${f(a - tick / 2)}" ${stroke}/><line x1="${f(at - tick / 2)}" y1="${f(b + tick / 2)}" x2="${f(at + tick / 2)}" y2="${f(b - tick / 2)}" ${stroke}/>` +
    (showText ? `<text transform="translate(${f(at - 0.6 * u)} ${f(mid)}) rotate(-90)" font-size="${f(size)}" text-anchor="middle" fill="${INK}">${label}</text>` : '')
}

/** Construit le dessin. Le plan doit être valide (validatePlan) ; un plan vide donne une feuille avec cartouche seul. */
export function buildPlanDrawing(doc: PlanDocument, opts: DrawingOptions): DrawingResult {
  const paper = opts.paper ?? 'A3'
  const P = PAPER_MM[paper]
  const margin = 8
  const cart = paper === 'A3' ? 34 : 30
  const band = 24 // largeur réservée aux chaînes de cotes (haut et gauche), en mm de papier
  const empty = doc.walls.length === 0 && doc.rooms.length === 0
  const fr = empty ? { minX: 0, minY: 0, maxX: 1000, maxY: 1000 } : outerFrame(doc)
  const bw = fr.maxX - fr.minX
  const bh = fr.maxY - fr.minY
  const availW = P.w - 2 * margin - 8 - band - 6
  const availH = P.h - 2 * margin - cart - 8 - band - 6
  const scale = SCALES.find((n) => bw / n <= availW && bh / n <= availH) ?? SCALES[SCALES.length - 1]
  const u = scale // 1 mm de papier, exprimé en mm de plan
  const ox = margin + 4 + band + (availW - bw / scale) / 2
  const oy = margin + 4 + band + (availH - bh / scale) / 2
  const metrics = computeMetrics(doc)
  const habitable = metrics.totals.areaM2

  let g = `<g transform="translate(${f(ox)} ${f(oy)}) scale(${f(1 / scale)}) translate(${f(-fr.minX)} ${f(-fr.minY)})" font-family="Arial, Helvetica, sans-serif">`

  // Pièces (fond blanc) puis murs puis ouvertures
  for (const r of doc.rooms) g += `<polygon points="${r.points.map((p) => `${p[0]},${p[1]}`).join(' ')}" fill="#fff"/>`
  for (const w of doc.walls) {
    g += `<line x1="${w.a[0]}" y1="${w.a[1]}" x2="${w.b[0]}" y2="${w.b[1]}" stroke="${w.kind === 'exterior' ? WALL_EXT : WALL_INT}" stroke-width="${w.thickness}" stroke-linecap="square"/>`
  }
  const walls = new Map(doc.walls.map((w) => [w.id, w]))
  for (const o of doc.openings) {
    const w = walls.get(o.wallId)
    if (w && wallLength(w) > 0) g += openingSvg(w, o, u)
  }

  // Mobilier indicatif
  const furniture = opts.furniture !== false ? buildFurniture(doc) : []
  for (const it of furniture) g += furnitureSvg(it, u)
  // Zones où l'on n'écrit pas : meubles et balayage des portes
  const keepClear = [
    ...furniture.map((it) => ({ x0: it.x, y0: it.y, x1: it.x + it.w, y1: it.y + it.h })),
    ...doc.openings.filter((o) => o.kind !== 'window').flatMap((o) => { const w = walls.get(o.wallId); return w ? [swingBox(w, o)] : [] }),
  ]

  // Noms, surfaces nettes et dimensions intérieures
  for (const r of doc.rooms) {
    const xs = r.points.map((p) => p[0]), ys = r.points.map((p) => p[1])
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2
    const rw = Math.max(...xs) - Math.min(...xs)
    const rm = metrics.rooms.find((x) => x.id === r.id)
    const rect = rectOfRoom(r)
    const name = r.name.length > 28 ? `${r.name.slice(0, 27)}…` : r.name
    const fit = Math.min(2.8 * u, rw / Math.max(6, name.length * 0.62))
    const lines = [{ t: name, s: fit, b: true }, { t: `${nfArea(rm?.areaM2 ?? 0)} m²`, s: Math.min(2.2 * u, fit * 0.85), b: false }]
    if (rect) lines.push({ t: `${m2(rect.w)} × ${m2(rect.h)}`, s: Math.min(1.9 * u, fit * 0.75), b: false })
    // Texte posé au centre de la pièce, ou décalé vers le premier endroit libre de meuble et de débattement de porte.
    const gap = 1.25
    const boxW = Math.max(name.length * lines[0].s * 0.6, 9 * lines[1].s * 0.6)
    const boxH = lines.reduce((sum, l) => sum + l.s * gap, 0)
    const bx0 = Math.min(...xs), by0 = Math.min(...ys), bx1 = Math.max(...xs), by1 = Math.max(...ys)
    let lx = cx, ly = cy
    const free = (px: number, py: number) => !keepClear.some((k) => px - boxW / 2 < k.x1 && k.x0 < px + boxW / 2 && py - boxH / 2 < k.y1 && k.y0 < py + boxH / 2)
    if (rect && !free(cx, cy)) {
      const spots: Array<[number, number]> = []
      for (let px = bx0 + boxW / 2; px <= bx1 - boxW / 2; px += 150) for (let py = by0 + boxH / 2; py <= by1 - boxH / 2; py += 150) spots.push([px, py])
      spots.sort((p, q) => Math.hypot(p[0] - cx, p[1] - cy) - Math.hypot(q[0] - cx, q[1] - cy))
      const hit = spots.find(([px, py]) => free(px, py))
      if (hit) [lx, ly] = hit
    }
    let y = ly - boxH / 2
    for (const l of lines) {
      g += `<text x="${f(lx)}" y="${f(y + l.s)}" font-size="${f(l.s)}" text-anchor="middle" fill="${INK}"${l.b ? ' font-weight="700"' : ''}>${esc(l.t)}</text>`
      y += l.s * gap
    }
  }

  // Cotes extérieures : chaîne (axes des murs) et cote hors tout, en haut et à gauche
  if (!empty && opts.dimensions !== false) {
    const xs = chainPoints(doc, fr, 'x')
    const ys = chainPoints(doc, fr, 'y')
    const tx = [fr.minX, ...xs.filter((v) => v > fr.minX + 5 && v < fr.maxX - 5), fr.maxX]
    const ty = [fr.minY, ...ys.filter((v) => v > fr.minY + 5 && v < fr.maxY - 5), fr.maxY]
    for (let i = 0; i + 1 < tx.length; i++) g += dimension(tx[i], tx[i + 1], fr.minY - 7 * u, fr.minY - 0.8 * u, false, u)
    g += dimension(fr.minX, fr.maxX, fr.minY - 14 * u, fr.minY - 0.8 * u, false, u)
    for (let i = 0; i + 1 < ty.length; i++) g += dimension(ty[i], ty[i + 1], fr.minX - 7 * u, fr.minX - 0.8 * u, true, u)
    g += dimension(fr.minY, fr.maxY, fr.minX - 14 * u, fr.minX - 0.8 * u, true, u)
  }
  g += '</g>'

  // Cadre, flèche du nord, échelle graphique, cartouche (en mm de papier)
  const lineH = 4.6
  const cx0 = margin
  const cy0 = P.h - margin - cart
  const col = (P.w - 2 * margin) / 3
  const cartTxt = (x: number, y: number, t: string, size = 2.7, bold = false) => `<text x="${f(x)}" y="${f(y)}" font-size="${size}" fill="${INK}"${bold ? ' font-weight="700"' : ''}>${esc(t)}</text>`
  const status = opts.status ?? 'BROUILLON — avant-projet préliminaire, à faire valider par un architecte ou un ingénieur avant tout usage pour l’exécution.'
  const wrap = (t: string, max: number): string[] => {
    const out: string[] = []
    let line = ''
    for (const word of t.split(' ')) { if ((line + ' ' + word).trim().length > max) { out.push(line); line = word } else line = (line + ' ' + word).trim() }
    if (line) out.push(line)
    return out
  }
  let c = `<rect x="${margin}" y="${margin}" width="${P.w - 2 * margin}" height="${P.h - 2 * margin}" fill="none" stroke="${INK}" stroke-width="0.5"/>`
  c += `<line x1="${cx0}" y1="${cy0}" x2="${P.w - margin}" y2="${cy0}" stroke="${INK}" stroke-width="0.5"/><line x1="${f(cx0 + col)}" y1="${cy0}" x2="${f(cx0 + col)}" y2="${P.h - margin}" stroke="${INK}" stroke-width="0.25"/><line x1="${f(cx0 + 2 * col)}" y1="${cy0}" x2="${f(cx0 + 2 * col)}" y2="${P.h - margin}" stroke="${INK}" stroke-width="0.25"/>`
  c += cartTxt(cx0 + 3, cy0 + 7, opts.title.length > 44 ? `${opts.title.slice(0, 43)}…` : opts.title, 4.4, true)
  c += cartTxt(cx0 + 3, cy0 + 7 + lineH + 1, `Plan du niveau ${opts.level}`, 3.2)
  c += cartTxt(cx0 + 3, cy0 + 7 + 2 * lineH + 2, `Date : ${opts.date}`, 2.7)
  c += cartTxt(cx0 + 3, cy0 + 7 + 3 * lineH + 2, `Échelle 1:${scale} · feuille ${paper} paysage`, 2.7)
  c += cartTxt(cx0 + col + 3, cy0 + 7, 'Surfaces', 3.2, true)
  c += cartTxt(cx0 + col + 3, cy0 + 7 + lineH, `Habitable (nette) : ${nfArea(habitable)} m²`)
  c += cartTxt(cx0 + col + 3, cy0 + 7 + 2 * lineH, empty ? 'Emprise hors tout : —' : `Hors tout (murs compris) : ${m2(bw)} × ${m2(bh)} m`)
  c += cartTxt(cx0 + col + 3, cy0 + 7 + 3 * lineH, `Volume : ${nfArea(metrics.totals.volumeM3)} m³ · cotes en mètres`)
  c += cartTxt(cx0 + 2 * col + 3, cy0 + 7, 'Statut', 3.2, true)
  wrap(status, Math.floor((col - 6) / 1.45)).slice(0, 4).forEach((l, i) => { c += cartTxt(cx0 + 2 * col + 3, cy0 + 7 + (i + 1) * 3.6, l, 2.4) })
  c += cartTxt(cx0 + 2 * col + 3, P.h - margin - 2.2, `Nord supposé en haut · mobilier indicatif · moteur ${PLAN_ENGINE_VERSION}`, 2)

  // Flèche du nord (supposé) en haut à droite du dessin
  const nx = P.w - margin - 14
  const ny = margin + 12
  c += `<g transform="translate(${nx} ${ny})"><circle r="5" fill="none" stroke="${INK}" stroke-width="0.3"/><polygon points="0,-4.4 2,2.2 0,1 -2,2.2" fill="${INK}"/><text y="-6.4" font-size="3" font-weight="700" text-anchor="middle" fill="${INK}">N</text></g>`

  // Échelle graphique : 0 – 1 – 2 m (ou 0 – 5 – 10 m aux petites échelles)
  const unit = scale >= 200 ? 5000 : 1000
  const seg = unit / scale
  const sx = margin + 6
  const sy = cy0 - 7
  c += `<g transform="translate(${sx} ${sy})" font-size="2.2" fill="${INK}">`
  for (let i = 0; i < 2; i++) c += `<rect x="${f(i * seg)}" y="0" width="${f(seg)}" height="1.6" fill="${i % 2 === 0 ? INK : '#fff'}" stroke="${INK}" stroke-width="0.2"/>`
  c += `<text x="0" y="-0.8" text-anchor="middle">0</text><text x="${f(seg)}" y="-0.8" text-anchor="middle">${unit / 1000}</text><text x="${f(2 * seg)}" y="-0.8" text-anchor="middle">${(2 * unit) / 1000} m</text></g>`

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${P.w}mm" height="${P.h}mm" viewBox="0 0 ${P.w} ${P.h}" font-family="Arial, Helvetica, sans-serif"><title>${esc(opts.title)} — niveau ${esc(opts.level)}</title><rect width="${P.w}" height="${P.h}" fill="#fff"/>${g}${c}</svg>`
  return { svg, scale, paper, outer: { width: Math.round(bw), depth: Math.round(bh) }, habitableM2: habitable }
}

/** Page HTML autonome pour l'impression : le navigateur enregistre en PDF vectoriel (Imprimer → Enregistrer au format PDF). */
export function printablePage(drawing: DrawingResult, title: string): string {
  const P = PAPER_MM[drawing.paper]
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title>` +
    `<style>@page{size:${drawing.paper} landscape;margin:0}html,body{margin:0;background:#e9eae6}body{font-family:Arial,sans-serif}` +
    `.bar{position:sticky;top:0;display:flex;gap:12px;align-items:center;flex-wrap:wrap;padding:10px 14px;background:#12233B;color:#fff;font-size:14px}` +
    `.bar button{min-height:40px;padding:0 16px;font-size:15px;border:0;background:#fff;color:#12233B;font-weight:700;cursor:pointer}` +
    `.sheet{margin:12px auto;max-width:min(100%,${P.w * 4}px);background:#fff;box-shadow:0 1px 6px rgba(0,0,0,.25)}.sheet svg{display:block;width:100%;height:auto}` +
    `@media print{.bar{display:none}html,body{background:#fff}.sheet{margin:0;max-width:none;box-shadow:none}.sheet svg{width:${P.w}mm;height:${P.h}mm}}</style></head>` +
    `<body><div class="bar"><button type="button" onclick="window.print()">Imprimer / Enregistrer en PDF</button><span>Feuille ${drawing.paper} paysage, échelle 1:${drawing.scale}. Dans la boîte d’impression : échelle 100 %, marges aucune.</span></div>` +
    `<div class="sheet">${drawing.svg}</div></body></html>`
}