/**
 * Projets via l'API Laravel. Mêmes signatures que le service simulé.
 * Le serveur attribue la référence (P-AAAA-NNN), pose les dates réelles selon le statut et filtre ce que
 * chaque profil voit : un compte « client » ne reçoit que les projets de son client.
 */
import type { Project, ProjectsService } from '../../types/project'
import { api, ApiError } from './httpClient'

export const apiProjectsService: ProjectsService = {
  async list(query = {}) {
    const res = await api.get<{ data: Project[] }>('/projects', {
      search: query.search?.trim(),
      status: query.status,
      clientId: query.clientId,
      includeArchived: query.includeArchived ? true : undefined,
    })
    return res.data
  },

  /** Introuvable, ou hors de portée du profil : null (le serveur répond 404 dans les deux cas). */
  async get(id) {
    try {
      const res = await api.get<{ data: Project }>(`/projects/${encodeURIComponent(id)}`)
      return res.data
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null
      throw e
    }
  },

  async create(input) {
    const res = await api.post<{ data: Project }>('/projects', input)
    return res.data
  },

  async update(id, input) {
    const res = await api.put<{ data: Project }>(`/projects/${encodeURIComponent(id)}`, input)
    return res.data
  },

  async setStatus(id, status) {
    const res = await api.patch<{ data: Project }>(`/projects/${encodeURIComponent(id)}/status`, { status })
    return res.data
  },
}