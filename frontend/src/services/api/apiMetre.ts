/**
 * Lignes de métré via l'API Laravel. Mêmes signatures que le service simulé.
 *
 * Le serveur est la référence du calcul : il recalcule le résultat (surface, volume, périmètre, saisie manuelle)
 * à partir de la méthode et de la saisie, et pose lui-même le statut initial, l'auteur et les dates. L'aperçu
 * du formulaire est calculé aussi côté navigateur, mais ce résultat n'est JAMAIS envoyé.
 */
import type { MetreLine, MetreLineInput, MetreService } from '../../types/metre'
import { api } from './httpClient'

/** Seule la saisie part : ni le résultat, ni le projet (dans l'adresse), ni l'auteur ou les dates. */
const toBody = (input: MetreLineInput) => ({
  workItemId: input.workItemId,
  method: input.method,
  roomId: input.roomId,
  inputs: input.inputs,
  note: input.note,
  status: input.status,
})

export const apiMetreService: MetreService = {
  async list(projectId) {
    const res = await api.get<{ data: MetreLine[] }>(`/projects/${encodeURIComponent(projectId)}/metre-lines`)
    return res.data
  },

  async create(input) {
    const res = await api.post<{ data: MetreLine }>(`/projects/${encodeURIComponent(input.projectId)}/metre-lines`, toBody(input))
    return res.data
  },

  async update(id, input) {
    const res = await api.put<{ data: MetreLine }>(`/metre-lines/${encodeURIComponent(id)}`, toBody(input))
    return res.data
  },

  async remove(id) {
    await api.delete(`/metre-lines/${encodeURIComponent(id)}`)
  },
}