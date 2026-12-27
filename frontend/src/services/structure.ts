/**
 * Service Niveaux et pièces : simulé en mémoire, ou branché sur l'API Laravel (/api/v1/projects/{id}/structure,
 * /levels, /rooms) quand VITE_API_URL est renseignée. Même contrat dans les deux cas.
 */
import type { Level, Room, RoomInput, StructureService } from '../types/structure'
import { apiStructureService } from './api/apiStructure'
import { isApiMode } from './api/httpClient'

const delay = (ms = 250) => new Promise<void>((resolve) => window.setTimeout(resolve, ms))
const today = () => new Date().toISOString().slice(0, 10)

/** Remplacé par l'utilisateur connecté quand l'authentification sera branchée. */
const CURRENT_USER = 'Utilisateur démo'

let levels: Level[] = [
  { id: 'd3a30000-0000-4000-8000-000000000001', projectId: 'd3a20000-0000-4000-8000-000000000001', name: 'Rez-de-chaussée', order: 1 },
  { id: 'd3a30000-0000-4000-8000-000000000002', projectId: 'd3a20000-0000-4000-8000-000000000001', name: 'Étage 1', order: 2 },
]

let rooms: Room[] = [
  {
    id: 'd3a40000-0000-4000-8000-000000000001',
    projectId: 'd3a20000-0000-4000-8000-000000000001',
    levelId: 'd3a30000-0000-4000-8000-000000000001',
    name: 'Séjour',
    length: 6.4,
    width: 4.8,
    height: 2.8,
    openings: [
      { id: 'o1', label: 'Porte d’entrée', width: 0.9, height: 2.1, quantity: 1 },
      { id: 'o2', label: 'Fenêtre', width: 1.2, height: 1.2, quantity: 2 },
    ],
    source: 'releve_chantier',
    status: 'validee',
    recordedBy: 'Njaka Rabe',
    recordedAt: '2026-10-12',
    validatedAt: '2026-10-14',
  },
  {
    id: 'd3a40000-0000-4000-8000-000000000002',
    projectId: 'd3a20000-0000-4000-8000-000000000001',
    levelId: 'd3a30000-0000-4000-8000-000000000001',
    name: 'Cuisine',
    length: 3.5,
    width: 3.2,
    height: 2.8,
    openings: [{ id: 'o3', label: 'Fenêtre', width: 1.2, height: 1.2, quantity: 1 }],
    source: 'plan',
    sourceNote: 'Plan architecte, indice B',
    status: 'a_verifier',
    recordedBy: 'Njaka Rabe',
    recordedAt: '2026-10-12',
  },
  {
    id: 'd3a40000-0000-4000-8000-000000000003',
    projectId: 'd3a20000-0000-4000-8000-000000000001',
    levelId: 'd3a30000-0000-4000-8000-000000000002',
    name: 'Chambre 1',
    length: 4,
    width: 3.5,
    height: 2.7,
    openings: [{ id: 'o4', label: 'Fenêtre', width: 1.2, height: 1.2, quantity: 1 }],
    source: 'estimation',
    status: 'brouillon',
    recordedBy: 'Njaka Rabe',
    recordedAt: '2026-10-13',
  },
]

const stamp = (input: RoomInput, previous?: Room): Pick<Room, 'recordedBy' | 'recordedAt' | 'validatedAt'> => ({
  recordedBy: CURRENT_USER,
  recordedAt: today(),
  validatedAt: input.status === 'validee' ? (previous?.status === 'validee' ? previous.validatedAt : today()) : undefined,
})

const mockStructureService: StructureService = {
  async load(projectId: string): Promise<{ levels: Level[]; rooms: Room[] }> {
    await delay()
    return {
      levels: levels.filter((l) => l.projectId === projectId).sort((a, b) => a.order - b.order),
      rooms: rooms.filter((r) => r.projectId === projectId),
    }
  },

  async createLevel(projectId: string, name: string): Promise<Level> {
    await delay()
    const order = Math.max(0, ...levels.filter((l) => l.projectId === projectId).map((l) => l.order)) + 1
    const level: Level = { id: crypto.randomUUID(), projectId, name: name.trim(), order }
    levels = [...levels, level]
    return level
  },

  async updateLevel(id: string, name: string): Promise<Level> {
    await delay()
    const current = levels.find((l) => l.id === id)
    if (!current) throw new Error('Niveau introuvable')
    const updated = { ...current, name: name.trim() }
    levels = levels.map((l) => (l.id === id ? updated : l))
    return updated
  },

  /** Refuse de supprimer un niveau qui contient encore des pièces. */
  async deleteLevel(id: string): Promise<void> {
    await delay()
    if (rooms.some((r) => r.levelId === id)) {
      throw new Error('Ce niveau contient encore des pièces. Déplacez-les ou supprimez-les d’abord.')
    }
    levels = levels.filter((l) => l.id !== id)
  },

  async createRoom(input: RoomInput): Promise<Room> {
    await delay()
    const room: Room = { ...input, id: crypto.randomUUID(), ...stamp(input) }
    rooms = [...rooms, room]
    return room
  },

  async updateRoom(id: string, input: RoomInput): Promise<Room> {
    await delay()
    const current = rooms.find((r) => r.id === id)
    if (!current) throw new Error('Pièce introuvable')
    const updated: Room = { ...current, ...input, ...stamp(input, current) }
    rooms = rooms.map((r) => (r.id === id ? updated : r))
    return updated
  },

  async deleteRoom(id: string): Promise<void> {
    await delay()
    rooms = rooms.filter((r) => r.id !== id)
  },
}

/** Serveur Laravel si VITE_API_URL est renseignée, sinon service simulé en mémoire. */
export const structureService: StructureService = isApiMode ? apiStructureService : mockStructureService