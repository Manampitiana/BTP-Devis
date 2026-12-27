/**
 * Plans de niveau via l'API Laravel. Mêmes signatures que le service simulé.
 *
 * Le serveur est la référence : il valide le dessin en entier (bornes, polygones simples, ouvertures dans leur mur, pièces
 * sans chevauchement), recalcule TOUTES les surfaces (le navigateur n'envoie que le dessin), refuse un enregistrement
 * fondé sur une révision périmée (409) et garde l'historique de chaque enregistrement.
 */
import type { PlanRevisionDetail, PlanRevisionInfo, PlanState, PlansService } from '../../types/plan'
import { PlanConflictError } from '../../types/plan'
import { api, ApiError } from './httpClient'

const base = (levelId: string) => `/levels/${encodeURIComponent(levelId)}/plan`

export const apiPlansService: PlansService = {
  async get(levelId) {
    const res = await api.get<{ data: PlanState }>(base(levelId))
    return res.data
  },

  async save(levelId, input) {
    try {
      const res = await api.put<{ data: PlanState }>(base(levelId), { baseRevision: input.baseRevision, document: input.document, note: input.note })
      return res.data
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) throw new PlanConflictError(e.message)
      // 422 : les erreurs du plan arrivent sous la clé « document », une par ligne.
      if (e instanceof ApiError && e.status === 422 && e.fieldErrors.document?.length) throw new ApiError(e.fieldErrors.document.join(' '), 422, e.code, e.fieldErrors)
      throw e
    }
  },

  async revisions(levelId) {
    const res = await api.get<{ data: PlanRevisionInfo[] }>(`${base(levelId)}/revisions`)
    return res.data
  },

  async revision(levelId, revision) {
    const res = await api.get<{ data: PlanRevisionDetail }>(`${base(levelId)}/revisions/${revision}`)
    return res.data
  },
}