/**
 * Fournisseurs via l'API Laravel. Mêmes signatures que le service simulé.
 * Le nom est unique sans tenir compte de la casse ni des accents : le serveur répond 422 sinon.
 */
import type { Supplier, SuppliersService } from '../../types/supplier'
import { api, ApiError } from './httpClient'

export const apiSuppliersService: SuppliersService = {
  async list(query = {}) {
    const res = await api.get<{ data: Supplier[] }>('/suppliers', { includeInactive: query.includeInactive ? true : undefined })
    return res.data
  },

  async get(id) {
    try {
      const res = await api.get<{ data: Supplier }>(`/suppliers/${encodeURIComponent(id)}`)
      return res.data
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null
      throw e
    }
  },

  async create(input) {
    const res = await api.post<{ data: Supplier }>('/suppliers', input)
    return res.data
  },

  async update(id, input) {
    const res = await api.put<{ data: Supplier }>(`/suppliers/${encodeURIComponent(id)}`, input)
    return res.data
  },

  /** Désactive ou réactive : les prix déjà saisis gardent leur fournisseur. */
  async setActive(id, active) {
    await api.patch(`/suppliers/${encodeURIComponent(id)}/active`, { active })
  },
}