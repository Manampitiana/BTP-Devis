/**
 * Clients via l'API Laravel. Mêmes signatures que le service simulé.
 * Le serveur filtre déjà ce que chaque profil voit : un compte « client » ne reçoit que sa propre fiche.
 */
import type { ClientsService } from '../../types/client'
import type { Client } from '../../types/client'
import { api, ApiError } from './httpClient'

export const apiClientsService: ClientsService = {
  async list(query = {}) {
    const res = await api.get<{ data: Client[] }>('/clients', {
      search: query.search?.trim(),
      type: query.type,
      includeArchived: query.includeArchived ? true : undefined,
    })
    return res.data
  },

  /** Fiche introuvable, ou hors de portée du profil : null (le serveur répond 404 dans les deux cas). */
  async get(id) {
    try {
      const res = await api.get<{ data: Client }>(`/clients/${encodeURIComponent(id)}`)
      return res.data
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null
      throw e
    }
  },

  /** Tous les clients, archivés compris, pour rattacher un compte « client ». Réservé aux administrateurs. */
  async listAllForAdmin() {
    const res = await api.get<{ data: Client[] }>('/clients', { includeArchived: true })
    return res.data
  },

  async create(input) {
    const res = await api.post<{ data: Client }>('/clients', input)
    return res.data
  },

  async update(id, input) {
    const res = await api.put<{ data: Client }>(`/clients/${encodeURIComponent(id)}`, input)
    return res.data
  },

  async setArchived(id, archived) {
    const res = await api.patch<{ data: Client }>(`/clients/${encodeURIComponent(id)}/archive`, { archived })
    return res.data
  },
}