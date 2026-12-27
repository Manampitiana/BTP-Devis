/**
 * Lots, ouvrages et recettes via l'API Laravel. Mêmes signatures que le service simulé.
 * Le serveur remet une recette en brouillon dès qu'elle est modifiée, réserve sa validation aux personnes
 * autorisées (droit « valider » le catalogue) et refuse de valider une recette vide.
 */
import type { RecipeComponent, RecipeStatus, WorkCategory, WorkItem, WorksService } from '../../types/works'
import { api, ApiError } from './httpClient'

export const apiWorksService: WorksService = {
  async listCategories() {
    const res = await api.get<{ data: WorkCategory[] }>('/work-categories')
    return res.data
  },

  async createCategory(input) {
    const res = await api.post<{ data: WorkCategory }>('/work-categories', input)
    return res.data
  },

  async updateCategory(id, input) {
    const res = await api.put<{ data: WorkCategory }>(`/work-categories/${encodeURIComponent(id)}`, input)
    return res.data
  },

  async setCategoryActive(id, active) {
    await api.patch(`/work-categories/${encodeURIComponent(id)}/active`, { active })
  },

  async listItems(query = {}) {
    const res = await api.get<{ data: WorkItem[] }>('/work-items', {
      search: query.search?.trim(),
      categoryId: query.categoryId,
      includeInactive: query.includeInactive ? true : undefined,
    })
    return res.data
  },

  async getItem(id) {
    try {
      const res = await api.get<{ data: WorkItem }>(`/work-items/${encodeURIComponent(id)}`)
      return res.data
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null
      throw e
    }
  },

  async createItem(input) {
    const res = await api.post<{ data: WorkItem }>('/work-items', input)
    return res.data
  },

  async updateItem(id, input) {
    const res = await api.put<{ data: WorkItem }>(`/work-items/${encodeURIComponent(id)}`, input)
    return res.data
  },

  async duplicateItem(id) {
    const res = await api.post<{ data: WorkItem }>(`/work-items/${encodeURIComponent(id)}/duplicate`)
    return res.data
  },

  async setItemActive(id, active) {
    await api.patch(`/work-items/${encodeURIComponent(id)}/active`, { active })
  },

  /** Les identifiants des composants ne partent pas : le serveur en attribue de nouveaux à chaque enregistrement. */
  async saveRecipe(id, components: RecipeComponent[]) {
    const res = await api.put<{ data: WorkItem }>(`/work-items/${encodeURIComponent(id)}/recipe`, {
      components: components.map((c) => ({
        materialId: c.materialId,
        quantityPerUnit: c.quantityPerUnit,
        lossPct: c.lossPct,
        technicalRef: c.technicalRef,
      })),
    })
    return res.data
  },

  async setRecipeStatus(id, status: RecipeStatus) {
    const res = await api.patch<{ data: WorkItem }>(`/work-items/${encodeURIComponent(id)}/recipe-status`, { status })
    return res.data
  },
}