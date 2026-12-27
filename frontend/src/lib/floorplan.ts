/**
 * Plan SCHÉMATIQUE d'un niveau, produit automatiquement à partir des pièces saisies (nom, longueur, largeur, ouvertures).
 *
 * Ce que ce plan EST : un rangement automatique des pièces, à leurs dimensions réelles et à l'échelle, qui permet de
 * contrôler d'un coup d'œil les noms, les dimensions et les surfaces.
 * Ce qu'il N'EST PAS : un plan d'architecte. La position réelle des pièces dans le bâtiment, l'épaisseur des murs et
 * l'emplacement des portes et fenêtres ne sont pas connus (l'application ne les enregistre pas) : le plan ne les invente
 * donc pas. Les ouvertures sont indiquées par leur nombre, pas dessinées sur un mur. Il ne sert ni de plan d'exécution ni
 * de justificatif de structure (cahier des charges, 2.3).
 *
 * Logique pure (aucune dépendance à React ni au DOM) : le même texte SVG sert à l'affichage, au téléchargement et aux
 * vérifications (verification/check17.ts).
 */

export interface PlanOpening {
  label: string
  quantity: number
}

export interface PlanRoomInput {
  id: string
  name: string
  /** Mètres. La longueur est portée horizontalement. */
  length: number
  width: number
  openings: readonly PlanOpening[]
}

export interface PlacedRoom {
  id: string
  name: string
  /** Position du coin haut gauche et dimensions, en mètres. */
  x: number
  y: number
  w: number
  h: number
  openings: readonly PlanOpening[]
}

export interface PlanLayout {
  rooms: PlacedRoom[]
  /** Dimensions du dessin, en mètres. */
  width: number
  height: number
  /** Noms des pièces écartées : dimensions manquantes ou invalides. */
  skipped: string[]
}

/** Espace laissé entre deux pièces, en mètres : lisible, sans prétendre représenter l'épaisseur d'un mur. */
export const ROOM_GAP = 0.3

const round3 = (n: number): number => Math.round(n * 1000) / 1000
const validSide = (n: number): boolean => Number.isFinite(n) && n > 0

/**
 * Range les pièces ligne par ligne (dans l'ordre de saisie) : une nouvelle ligne commence quand la suivante dépasserait
 * la largeur visée, environ 1,5 fois le côté d'un carré de même surface. Aucune pièce ne se chevauche.
 */
export function layoutRooms(rooms: readonly PlanRoomInput[]): PlanLayout {
  const valid = rooms.filter((r) => validSide(r.length) && validSide(r.width))
  const skipped = rooms.filter((r) => !(validSide(r.length) && validSide(r.width))).map((r) => r.name)
  if (valid.length === 0) return { rooms: [], width: 0, height: 0, skipped }

  const totalArea = valid.reduce((sum, r) => sum + r.length * r.width, 0)
  const target = Math.max(Math.max(...valid.map((r) => r.length)), Math.sqrt(totalArea) * 1.5)

  const placed: PlacedRoom[] = []
  let x = 0
  let y = 0
  let rowHeight = 0
  for (const r of valid) {
    if (x > 0 && x + r.length > target) {
      y += rowHeight + ROOM_GAP
      x = 0
      rowHeight = 0
    }
    placed.push({ id: r.id, name: r.name, x: round3(x), y: round3(y), w: round3(r.length), h: round3(r.width), openings: r.openings })
    x += r.length + ROOM_GAP
    rowHeight = Math.max(rowHeight, r.width)
  }

  return {
    rooms: placed,
    width: round3(Math.max(...placed.map((p) => p.x + p.w))),
    height: round3(y + rowHeight),
    skipped,
  }
}

const normalize = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** « 1 porte, 2 fenêtres, 1 autre ouverture » ; texte vide s'il n'y a aucune ouverture. */
export function summarizeOpenings(openings: readonly PlanOpening[]): string {
  let doors = 0
  let windows = 0
  let others = 0
  for (const o of openings) {
    const q = Number.isFinite(o.quantity) && o.quantity > 0 ? Math.round(o.quantity) : 0
    const label = normalize(o.label)
    if (label.includes('porte')) doors += q
    else if (label.includes('fenetre') || label.includes('baie') || label.includes('vitr')) windows += q
    else others += q
  }
  const parts: string[] = []
  if (doors > 0) parts.push(`${doors} ${doors > 1 ? 'portes' : 'porte'}`)
  if (windows > 0) parts.push(`${windows} ${windows > 1 ? 'fenêtres' : 'fenêtre'}`)
  if (others > 0) parts.push(`${others} ${others > 1 ? 'autres ouvertures' : 'autre ouverture'}`)
  return parts.join(', ')
}

// ---------------------------------------------------------------------------------------------------------------------
// Dessin SVG

export interface PlanPalette {
  background: string
  wall: string
  room: string
  text: string
  muted: string
}

/** Couleurs par défaut (celles de l'interface) : un fichier SVG exporté n'a pas accès aux variables CSS de la page. */
export const DEFAULT_PALETTE: PlanPalette = { background: '#FAFAF8', wall: '#12233B', room: '#F6DFD1', text: '#12233B', muted: '#4A5668' }

export const escapeXml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

const numberFormat = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 })
const fmt = (n: number): string => numberFormat.format(n)
const f2 = (n: number): string => String(round3(n))

/** Texte réduit pour tenir dans une largeur : taille diminuée jusqu'à un minimum, puis texte coupé avec « … ». */
export function fitText(text: string, maxWidth: number, size: number, minSize: number): { text: string; size: number } {
  const charWidth = 0.58
  let s = size
  if (text.length * s * charWidth > maxWidth) s = Math.max(minSize, maxWidth / (text.length * charWidth))
  const maxChars = Math.max(1, Math.floor(maxWidth / (s * charWidth)))
  return { text: text.length > maxChars ? `${text.slice(0, Math.max(1, maxChars - 1))}…` : text, size: s }
}

const SCALE_STEPS = [1, 2, 5, 10, 20, 50]

/** Longueur de la barre d'échelle : la plus grande graduation qui tient dans le tiers de la largeur. */
export function scaleBarLength(width: number): number {
  const fit = SCALE_STEPS.filter((s) => s <= width / 3)
  return fit.length > 0 ? fit[fit.length - 1] : 1
}

/** Le plan en texte SVG autonome (aucune dépendance externe). Tout texte saisi est échappé. */
export function planToSvg(layout: PlanLayout, title: string, palette: PlanPalette = DEFAULT_PALETTE): string {
  const pad = round3(Math.max(layout.width, layout.height) * 0.04 + 0.5)
  const viewW = layout.width + 2 * pad
  const base = Math.max(0.25, viewW * 0.017)
  const footer = base * 4.2
  const viewH = layout.height + 2 * pad + footer
  const wall = base * 0.16

  const parts: string[] = []
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${f2(-pad)} ${f2(-pad)} ${f2(viewW)} ${f2(viewH)}" width="100%" role="img" aria-labelledby="plan-title" font-family="IBM Plex Sans, Arial, sans-serif">`,
  )
  parts.push(`<title id="plan-title">${escapeXml(title)}</title>`)
  parts.push(`<rect x="${f2(-pad)}" y="${f2(-pad)}" width="${f2(viewW)}" height="${f2(viewH)}" fill="${palette.background}"/>`)

  for (const r of layout.rooms) {
    parts.push(`<g><rect x="${f2(r.x)}" y="${f2(r.y)}" width="${f2(r.w)}" height="${f2(r.h)}" fill="${palette.room}" stroke="${palette.wall}" stroke-width="${f2(wall)}"/>`)

    const area = Math.round(r.w * r.h * 1000) / 1000
    const lineHeight = base * 1.35
    const maxLines = Math.max(1, Math.floor((r.h - base * 0.6) / lineHeight))
    const openings = summarizeOpenings(r.openings)
    const lines: Array<{ text: string; size: number; color: string; weight: string }> = []
    const nameFit = fitText(r.name, r.w - base * 0.8, base * 1.15, base * 0.6)
    lines.push({ text: nameFit.text, size: nameFit.size, color: palette.text, weight: '700' })
    if (maxLines >= 2) lines.push({ text: `${fmt(r.w)} × ${fmt(r.h)} m`, size: base * 0.85, color: palette.muted, weight: '400' })
    if (maxLines >= 3) lines.push({ text: `${fmt(area)} m²`, size: base * 0.85, color: palette.text, weight: '600' })
    if (maxLines >= 4 && openings !== '') lines.push({ text: openings, size: base * 0.75, color: palette.muted, weight: '400' })

    const total = lines.length * lineHeight
    let ty = r.y + r.h / 2 - total / 2 + lineHeight * 0.75
    for (const line of lines) {
      const fit = fitText(line.text, r.w - base * 0.6, line.size, base * 0.5)
      parts.push(
        `<text x="${f2(r.x + r.w / 2)}" y="${f2(ty)}" text-anchor="middle" font-size="${f2(fit.size)}" font-weight="${line.weight}" fill="${line.color}">${escapeXml(fit.text)}</text>`,
      )
      ty += lineHeight
    }
    parts.push('</g>')
  }

  // Barre d'échelle : sa longueur réelle est celle écrite à côté.
  const bar = scaleBarLength(layout.width)
  const by = layout.height + pad * 0.4 + base * 1.2
  parts.push(
    `<g><line x1="0" y1="${f2(by)}" x2="${f2(bar)}" y2="${f2(by)}" stroke="${palette.wall}" stroke-width="${f2(wall * 1.5)}"/>` +
      `<line x1="0" y1="${f2(by - base * 0.4)}" x2="0" y2="${f2(by + base * 0.4)}" stroke="${palette.wall}" stroke-width="${f2(wall)}"/>` +
      `<line x1="${f2(bar)}" y1="${f2(by - base * 0.4)}" x2="${f2(bar)}" y2="${f2(by + base * 0.4)}" stroke="${palette.wall}" stroke-width="${f2(wall)}"/>` +
      `<text x="${f2(bar + base * 0.6)}" y="${f2(by + base * 0.35)}" font-size="${f2(base * 0.9)}" fill="${palette.text}">${bar} m</text></g>`,
  )
  parts.push(
    `<text x="${f2(layout.width)}" y="${f2(by + base * 0.35)}" text-anchor="end" font-size="${f2(base * 0.75)}" fill="${palette.muted}">Schéma automatique : position des pièces non réelle</text>`,
  )
  parts.push('</svg>')
  return parts.join('')
}