/**
 * Service Plans de niveau : simulé en mémoire, ou branché sur l'API Laravel (/api/v1/levels/{id}/plan) quand VITE_API_URL
 * est renseignée. Même contrat dans les deux cas. Le service simulé applique les mêmes règles que le serveur : plan validé
 * en entier, métré recalculé, verrou de révision, historique.
 */
import { computeMetrics, validatePlan } from '../lib/plan'
import type { PlanRevisionDetail, PlanRevisionInfo, PlanSaveInput, PlanState, PlansService } from '../types/plan'
import { PlanConflictError } from '../types/plan'
import { apiPlansService } from './api/apiPlans'
import { ApiError, isApiMode } from './api/httpClient'

const delay = (ms = 200) => new Promise<void>((resolve) => window.setTimeout(resolve, ms))
const today = () => new Date().toISOString().slice(0, 10)
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T
const CURRENT_USER = 'Utilisateur démo'

interface StoredRevision { revision: number; document: PlanSaveInput['document']; savedBy: string; savedAt: string; note: string | null }
const plans = new Map<string, StoredRevision[]>()

const mockPlansService: PlansService = {
  async get(levelId) {
    await delay()
    const history = plans.get(levelId)
    if (!history) return { exists: false, revision: 0, document: null, metrics: null }
    const current = history[history.length - 1]
    return { exists: true, revision: current.revision, document: clone(current.document), metrics: computeMetrics(current.document), updatedBy: current.savedBy, updatedAt: current.savedAt }
  },

  async save(levelId, input) {
    await delay()
    const history = plans.get(levelId) ?? []
    const current = history.length > 0 ? history[history.length - 1].revision : 0
    const errors = validatePlan(input.document)
    if (errors.length > 0) throw new ApiError(errors.join(' '), 422, undefined, { document: errors })
    if (input.baseRevision !== current) throw new PlanConflictError()

    const entry: StoredRevision = {
      revision: current + 1,
      document: clone(input.document),
      savedBy: CURRENT_USER,
      savedAt: new Date().toISOString(),
      note: input.note?.trim() ? input.note.trim() : null,
    }
    history.push(entry)
    plans.set(levelId, history.slice(-100))
    return { exists: true, revision: entry.revision, document: clone(entry.document), metrics: computeMetrics(entry.document), updatedBy: entry.savedBy, updatedAt: entry.savedAt } satisfies PlanState
  },

  async revisions(levelId) {
    await delay()
    return [...(plans.get(levelId) ?? [])].reverse().map((r): PlanRevisionInfo => ({ revision: r.revision, savedBy: r.savedBy, savedAt: r.savedAt, savedOn: r.savedAt.slice(0, 10) || today(), note: r.note }))
  },

  async revision(levelId, revision) {
    await delay()
    const found = plans.get(levelId)?.find((r) => r.revision === revision)
    if (!found) throw new ApiError('Révision introuvable.', 404)
    return { revision: found.revision, document: clone(found.document), metrics: computeMetrics(found.document), savedBy: found.savedBy, savedAt: found.savedAt, note: found.note } satisfies PlanRevisionDetail
  },
}

/** Serveur Laravel si VITE_API_URL est renseignée, sinon service simulé en mémoire. */
export const plansService: PlansService = isApiMode ? apiPlansService : mockPlansService