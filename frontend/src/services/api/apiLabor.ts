/**
 * Tarifs de main-d'œuvre via l'API Laravel. Mêmes signatures que le service simulé.
 * Le coût interne et le prix de vente sont des entiers en Ariary ; le prix de vente ne peut pas être 0.
 */
import type { LaborRate, LaborService } from '../../types/labor'
import { api } from './httpClient'

export const apiLaborService: LaborService = {
  async list(query = {}) {
    const res = await api.get<{ data: LaborRate[] }>('/labor-rates', { includeInactive: query.includeInactive ? true : undefined })
    return res.data
  },

  async create(input) {
    const res = await api.post<{ data: LaborRate }>('/labor-rates', input)
    return res.data
  },

  async update(id, input) {
    const res = await api.put<{ data: LaborRate }>(`/labor-rates/${encodeURIComponent(id)}`, input)
    return res.data
  },

  async setActive(id, active) {
    await api.patch(`/labor-rates/${encodeURIComponent(id)}/active`, { active })
  },
}