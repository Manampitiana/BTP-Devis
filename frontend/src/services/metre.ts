/**
 * Service Métré : simulé en mémoire, ou branché sur l'API Laravel (/api/v1/projects/{id}/metre-lines) quand
 * VITE_API_URL est renseignée. Même contrat dans les deux cas. Avec le serveur, le résultat de chaque ligne est
 * recalculé côté serveur. Les identifiants de démonstration sont ceux du seeder Laravel (DemoMetreSeeder).
 */
import type { MetreLine, MetreLineInput, MetreService } from '../types/metre'
import { apiMetreService } from './api/apiMetre'
import { isApiMode } from './api/httpClient'

const delay = (ms = 250) => new Promise<void>((resolve) => window.setTimeout(resolve, ms))
const today = () => new Date().toISOString().slice(0, 10)
const CURRENT_USER = 'Utilisateur démo'

let lines: MetreLine[] = [
  {
    id: 'd3ac0000-0000-4000-8000-000000000001',
    projectId: 'd3a20000-0000-4000-8000-000000000001',
    workItemId: 'd3a90000-0000-4000-8000-000000000003',
    roomId: 'd3a40000-0000-4000-8000-000000000001',
    method: 'room_floor_area',
    inputs: {},
    result: { value: 30.72, unit: 'm2', formula: 'L × l', params: { L: 6.4, l: 4.8 }, status: 'calculee', manual: false },
    status: 'calculee',
    recordedBy: 'Njaka Rabe',
    recordedAt: '2026-10-14',
  },
  {
    id: 'd3ac0000-0000-4000-8000-000000000002',
    projectId: 'd3a20000-0000-4000-8000-000000000001',
    workItemId: 'd3a90000-0000-4000-8000-000000000004',
    roomId: 'd3a40000-0000-4000-8000-000000000001',
    method: 'room_wall_area',
    inputs: {},
    result: { value: 57.95, unit: 'm2', formula: 'P × H − ouvertures', params: { P: 22.4, H: 2.8, ouvertures: 4.77 }, status: 'calculee', manual: false },
    status: 'calculee',
    recordedBy: 'Njaka Rabe',
    recordedAt: '2026-10-14',
  },
  {
    id: 'd3ac0000-0000-4000-8000-000000000003',
    projectId: 'd3a20000-0000-4000-8000-000000000001',
    workItemId: 'd3a90000-0000-4000-8000-000000000004',
    roomId: 'd3a40000-0000-4000-8000-000000000002',
    method: 'room_wall_area',
    inputs: {},
    result: { value: 36.08, unit: 'm2', formula: 'P × H − ouvertures', params: { P: 13.4, H: 2.8, ouvertures: 1.44 }, status: 'a_verifier', manual: false },
    status: 'a_verifier',
    recordedBy: 'Njaka Rabe',
    recordedAt: '2026-10-14',
  },
  {
    id: 'd3ac0000-0000-4000-8000-000000000004',
    projectId: 'd3a20000-0000-4000-8000-000000000001',
    workItemId: 'd3a90000-0000-4000-8000-000000000002',
    method: 'manual',
    inputs: { value: 2.5 },
    result: { value: 2.5, unit: 'm3', formula: 'Saisie manuelle', params: {}, status: 'a_verifier', manual: true },
    status: 'a_verifier',
    note: 'Estimation provisoire, à confirmer sur plan.',
    recordedBy: 'Njaka Rabe',
    recordedAt: '2026-10-15',
  },
]

const stamp = (input: MetreLineInput, previous?: MetreLine): Pick<MetreLine, 'recordedBy' | 'recordedAt' | 'validatedBy' | 'validatedAt'> => {
  const validated = input.status === 'validee'
  const keep = validated && previous?.status === 'validee'
  return {
    recordedBy: CURRENT_USER,
    recordedAt: today(),
    validatedBy: validated ? (keep ? previous?.validatedBy : CURRENT_USER) : undefined,
    validatedAt: validated ? (keep ? previous?.validatedAt : today()) : undefined,
  }
}

const mockMetreService: MetreService = {
  async list(projectId: string): Promise<MetreLine[]> {
    await delay()
    return lines.filter((l) => l.projectId === projectId)
  },

  async create(input: MetreLineInput): Promise<MetreLine> {
    await delay()
    const line: MetreLine = { ...input, id: crypto.randomUUID(), ...stamp(input) }
    lines = [...lines, line]
    return line
  },

  async update(id: string, input: MetreLineInput): Promise<MetreLine> {
    await delay()
    const current = lines.find((l) => l.id === id)
    if (!current) throw new Error('Ligne introuvable')
    const updated: MetreLine = { ...current, ...input, ...stamp(input, current) }
    lines = lines.map((l) => (l.id === id ? updated : l))
    return updated
  },

  async remove(id: string): Promise<void> {
    await delay()
    lines = lines.filter((l) => l.id !== id)
  },
}

/** Serveur Laravel si VITE_API_URL est renseignée, sinon service simulé en mémoire. */
export const metreService: MetreService = isApiMode ? apiMetreService : mockMetreService