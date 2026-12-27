/**
 * Niveaux et pièces via l'API Laravel. Même contrat que le service simulé.
 * Le serveur pose l'auteur et les dates de saisie, la validation humaine (droit « valider »), et refuse de
 * modifier une mesure validée à qui n'a pas ce droit : l'interface affiche simplement le message reçu.
 */
import type { Level, Room, RoomInput, StructureService } from '../../types/structure'
import { api } from './httpClient'

export const apiStructureService: StructureService = {
  async load(projectId) {
    const res = await api.get<{ data: { levels: Level[]; rooms: Room[] } }>(`/projects/${encodeURIComponent(projectId)}/structure`)
    return res.data
  },

  async createLevel(projectId, name) {
    const res = await api.post<{ data: Level }>(`/projects/${encodeURIComponent(projectId)}/levels`, { name: name.trim() })
    return res.data
  },

  async updateLevel(id, name) {
    const res = await api.put<{ data: Level }>(`/levels/${encodeURIComponent(id)}`, { name: name.trim() })
    return res.data
  },

  async deleteLevel(id) {
    await api.delete(`/levels/${encodeURIComponent(id)}`)
  },

  async createRoom(input: RoomInput) {
    const res = await api.post<{ data: Room }>(`/projects/${encodeURIComponent(input.projectId)}/rooms`, toBody(input))
    return res.data
  },

  async updateRoom(id, input: RoomInput) {
    const res = await api.put<{ data: Room }>(`/rooms/${encodeURIComponent(id)}`, toBody(input))
    return res.data
  },

  async deleteRoom(id) {
    await api.delete(`/rooms/${encodeURIComponent(id)}`)
  },
}

/** Seuls les champs saisis partent : le projet est dans l'adresse, l'auteur et les dates sont posés par le serveur. */
const toBody = (input: RoomInput) => ({
  name: input.name,
  levelId: input.levelId,
  length: input.length,
  width: input.width,
  height: input.height,
  openings: input.openings,
  source: input.source,
  sourceNote: input.sourceNote ?? null,
  status: input.status,
})