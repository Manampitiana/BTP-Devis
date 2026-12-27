/**
 * Service Main-d'œuvre : simulé en mémoire, ou branché sur l'API Laravel (/api/v1/labor-rates) quand
 * VITE_API_URL est renseignée. Les tarifs de démonstration sont INVENTÉS : ils ne constituent ni un barème
 * ni une référence. Les identifiants de démonstration sont ceux du seeder Laravel (DemoWorksSeeder).
 */
import type { LaborRate, LaborRateInput, LaborService } from '../types/labor'
import { apiLaborService } from './api/apiLabor'
import { isApiMode } from './api/httpClient'

const delay = (ms = 250) => new Promise<void>((resolve) => window.setTimeout(resolve, ms))
const today = () => new Date().toISOString().slice(0, 10)

const rate = (n: number, name: string, unit: LaborRate['unit'], cost: number, price: number): LaborRate => ({
  id: `d3ab0000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  name,
  unit,
  cost,
  price,
  active: true,
  isDemo: true,
  updatedAt: '2026-10-01',
})

let rates: LaborRate[] = [
  rate(1, 'Maçon', 'j', 18000, 25000),
  rate(2, 'Manœuvre', 'j', 9000, 12000),
  rate(3, 'Pose de carrelage', 'm2', 8000, 12000),
  rate(4, 'Peintre', 'm2', 3000, 4500),
  rate(5, 'Électricien', 'j', 20000, 28000),
]

const mockLaborService: LaborService = {
  async list(query: { includeInactive?: boolean } = {}): Promise<LaborRate[]> {
    await delay()
    return rates.filter((r) => query.includeInactive || r.active).sort((a, b) => a.name.localeCompare(b.name, 'fr'))
  },

  async create(input: LaborRateInput): Promise<LaborRate> {
    await delay()
    const created: LaborRate = { ...input, id: crypto.randomUUID(), active: true, isDemo: false, updatedAt: today() }
    rates = [...rates, created]
    return created
  },

  async update(id: string, input: LaborRateInput): Promise<LaborRate> {
    await delay()
    const current = rates.find((r) => r.id === id)
    if (!current) throw new Error('Tarif introuvable')
    const updated = { ...current, ...input, updatedAt: today() }
    rates = rates.map((r) => (r.id === id ? updated : r))
    return updated
  },

  async setActive(id: string, active: boolean): Promise<void> {
    await delay()
    rates = rates.map((r) => (r.id === id ? { ...r, active } : r))
  },
}

/** Serveur Laravel si VITE_API_URL est renseignée, sinon service simulé en mémoire. */
export const laborService: LaborService = isApiMode ? apiLaborService : mockLaborService