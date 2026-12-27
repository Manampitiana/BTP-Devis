/**
 * Matériaux et prix datés via l'API Laravel. Mêmes signatures que le service simulé.
 * Le serveur attribue la référence (MAT-001), recopie le nom du fournisseur dans chaque prix, tient l'historique
 * en ajout seul, et refuse de changer l'unité d'achat d'un matériau qui a déjà des prix.
 */
import type { Material, MaterialRow, MaterialsService, PriceEntry } from '../../types/catalog'
import { api, ApiError } from './httpClient'

export const apiMaterialsService: MaterialsService = {
  async list(query = {}) {
    const res = await api.get<{ data: MaterialRow[] }>('/materials', {
      search: query.search?.trim(),
      category: query.category,
      includeInactive: query.includeInactive ? true : undefined,
    })
    return res.data
  },

  async get(id) {
    try {
      const res = await api.get<{ data: MaterialRow }>(`/materials/${encodeURIComponent(id)}`)
      return res.data
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null
      throw e
    }
  },

  async create(input) {
    const res = await api.post<{ data: Material }>('/materials', input)
    return res.data
  },

  async update(id, input) {
    const res = await api.put<{ data: Material }>(`/materials/${encodeURIComponent(id)}`, input)
    return res.data
  },

  async setStatus(id, status) {
    const res = await api.patch<{ data: Material }>(`/materials/${encodeURIComponent(id)}/status`, { status })
    return res.data
  },

  /** Seuls les champs saisis partent : le nom du fournisseur, l'auteur et la date de saisie sont posés par le serveur. */
  async addPrice(materialId, input) {
    const res = await api.post<{ data: PriceEntry }>(`/materials/${encodeURIComponent(materialId)}/prices`, {
      price: input.price,
      effectiveDate: input.effectiveDate,
      supplierId: input.supplierId,
      region: input.region,
      source: input.source,
      sourceNote: input.sourceNote,
    })
    return res.data
  },
}