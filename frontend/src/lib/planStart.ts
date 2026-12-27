/**
 * Plan de départ d'un niveau qui n'a pas encore de plan enregistré.
 *
 * On essaie d'abord le moteur de variantes (couloir central, portes et fenêtres posées, note sur 100) ; si aucune variante valide
 * n'est trouvée, on retombe sur le rangement simple de lib/plan.ts. Dans tous les cas c'est un BROUILLON : rien n'est enregistré
 * avant que l'utilisateur le décide, et le plan reste modifiable.
 */
import { autoPlanFromRooms, type PlanDocument, type SourceRoom } from './plan'
import { generatePlanCandidates } from './planGenerator'

export type StartSource = 'couloir' | 'compact' | 'exact' | 'simple'

export interface StartingPlan {
  doc: PlanDocument
  skipped: string[]
  /** Des côtés de pièces ont été ajustés (surfaces gardées) : l'écran le signale. */
  adjusted: boolean
  source: StartSource
  /** Note sur 100 de la variante retenue (absente pour le rangement simple). */
  score?: number
}

/**
 * Niveau d'étage d'après son nom (« 1er étage », « R+1 », « Combles », « Niveau 2 »…). Le rez-de-chaussée, le sous-sol et le garage
 * ne sont pas des étages : leur porte d'entrée donne sur l'extérieur.
 */
export function isUpperLevel(name: string): boolean {
  const n = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  if (/rez|rdc|sous.?sol|garage|cave/.test(n)) return false
  return /etage|r\s*\+\s*[1-9]|combles?|niveau\s*[1-9]|mezzanine|\b[1-9](er|e|eme|nd)\b/.test(n)
}

/** Dimensions hors tout (murs compris, mm) d'un plan : sert à reprendre l'emprise du niveau du dessous. Null si le plan n'a pas de mur. */
export function outerSize(doc: PlanDocument): { width: number; depth: number } | null {
  if (doc.walls.length === 0) return null
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const w of doc.walls) {
    const h = w.thickness / 2
    for (const p of [w.a, w.b]) { x0 = Math.min(x0, p[0] - h); x1 = Math.max(x1, p[0] + h); y0 = Math.min(y0, p[1] - h); y1 = Math.max(y1, p[1] + h) }
  }
  return { width: Math.round(x1 - x0), depth: Math.round(y1 - y0) }
}

export function startingPlan(rooms: readonly SourceRoom[], options: { upper?: boolean } = {}): StartingPlan {
  const generated = generatePlanCandidates(rooms, { maxValid: 1, maxRejected: 0, upperLevel: options.upper === true })
  const best = generated.candidates.find((c) => c.valid)
  if (best) return { doc: best.doc, skipped: generated.skipped, adjusted: best.mode !== 'exact', source: best.mode, score: best.score }
  const simple = autoPlanFromRooms(rooms, 'compact')
  return { doc: simple.doc, skipped: simple.skipped, adjusted: simple.adjusted, source: 'simple' }
}