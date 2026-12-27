/**
 * Envoi des quantités du plan vers le métré du projet.
 *
 * Idempotent : chaque ligne envoyée porte une marque `[plan:<niveau>:<clé>]` dans sa note ; un deuxième envoi METTRE À JOUR la
 * ligne existante au lieu d'en créer une autre, donc la même quantité n'entre jamais deux fois dans le métré.
 * Les lignes sont des saisies manuelles : elles restent en brouillon tant qu'une personne ne les a pas contrôlées.
 * Avec le serveur, le résultat et le statut sont de toute façon recalculés côté serveur.
 */
import { computeMetre, initialStatus } from './metre'
import type { QuantityLine } from './planQuantities'
import type { MetreLine, MetreLineInput, MetreService } from '../types/metre'
import type { WorkItem } from '../types/works'

export const planTag = (levelId: string, key: string): string => `[plan:${levelId}:${key}]`

export interface SyncContext {
  projectId: string
  levelId: string
  levelName: string
  revision: number
}

export interface SyncReport {
  created: number
  updated: number
  lines: MetreLine[]
}

/** Construit la ligne de métré d'une quantité du plan pour un ouvrage. Erreur si l'unité de l'ouvrage n'est pas celle de la quantité. */
export function metreInputFor(line: QuantityLine, work: WorkItem, ctx: SyncContext): MetreLineInput {
  if (work.unit !== line.unit) throw new Error(`${line.label} : l’ouvrage « ${work.name} » est en ${work.unit}, la quantité est en ${line.unit}.`)
  const computed = computeMetre('manual', { value: line.quantity }, { unit: work.unit, structural: work.structural })
  if (!computed.ok) throw new Error(`${line.label} : ${computed.error}`)
  return {
    projectId: ctx.projectId,
    workItemId: work.id,
    method: 'manual',
    inputs: { value: line.quantity },
    result: computed.value.result,
    status: initialStatus(computed.value.result),
    note: `${planTag(ctx.levelId, line.key)} Issu du plan « ${ctx.levelName} », révision ${ctx.revision}. ${line.label}.`,
  }
}

export async function sendQuantitiesToMetre(
  service: MetreService,
  lines: readonly QuantityLine[],
  workFor: (line: QuantityLine) => WorkItem | undefined,
  ctx: SyncContext,
): Promise<SyncReport> {
  // Tout est validé AVANT la première écriture : une erreur d'unité n'envoie qu'une partie des lignes.
  const prepared = lines.flatMap((line) => {
    const work = workFor(line)
    return work ? [{ line, input: metreInputFor(line, work, ctx) }] : []
  })
  const existing = await service.list(ctx.projectId)
  const report: SyncReport = { created: 0, updated: 0, lines: [] }
  for (const { line, input } of prepared) {
    const prev = existing.find((m) => m.note?.startsWith(planTag(ctx.levelId, line.key)))
    if (prev) { report.lines.push(await service.update(prev.id, input)); report.updated++ } else { report.lines.push(await service.create(input)); report.created++ }
  }
  return report
}