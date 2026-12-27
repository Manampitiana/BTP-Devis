/**
 * Service Projets : simulé en mémoire, ou branché sur l'API Laravel (/api/v1/projects) quand VITE_API_URL
 * est renseignée. Mêmes signatures : les écrans ne changent pas. Les identifiants de démonstration sont
 * ceux du seeder Laravel (DemoProjectsSeeder).
 */
import type { Project, ProjectInput, ProjectQuery, ProjectsService, ProjectStatus } from '../types/project'
import { apiProjectsService } from './api/apiProjects'
import { isApiMode } from './api/httpClient'
import { session } from './session'

const delay = (ms = 250) => new Promise<void>((resolve) => window.setTimeout(resolve, ms))
const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const today = () => new Date().toISOString().slice(0, 10)

let projects: Project[] = [
  {
    id: 'd3a20000-0000-4000-8000-000000000001',
    reference: 'P-2026-001',
    name: 'Maison familiale Antsirabe',
    type: 'construction_neuve',
    description: 'Maison individuelle en R+1, fondations sur semelles filantes.',
    clientId: 'd3a10000-0000-4000-8000-000000000001',
    siteAddress: 'Lot 112, Ambohijatovo, Antsirabe',
    plannedStart: '2026-10-01',
    plannedEnd: '2027-03-31',
    actualStart: '2026-10-05',
    surfaceM2: 140,
    levels: 2,
    manager: 'Njaka Rabe',
    status: 'en_cours',
    isDemo: true,
    createdAt: '2026-09-20',
  },
  {
    id: 'd3a20000-0000-4000-8000-000000000002',
    reference: 'P-2026-002',
    name: 'Extension immeuble Zital',
    type: 'extension',
    clientId: 'd3a10000-0000-4000-8000-000000000002',
    siteAddress: 'Immeuble Zital, Ankorondrano, Antananarivo',
    plannedStart: '2027-01-15',
    plannedEnd: '2027-08-30',
    surfaceM2: 320,
    levels: 3,
    manager: 'Tiana Raharison',
    status: 'etude',
    isDemo: true,
    createdAt: '2026-10-02',
  },
  {
    id: 'd3a20000-0000-4000-8000-000000000003',
    reference: 'P-2026-003',
    name: 'Rénovation maison Tanambao',
    type: 'renovation',
    description: 'Reprise de la toiture, des revêtements et de la plomberie.',
    clientId: 'd3a10000-0000-4000-8000-000000000003',
    siteAddress: 'Tanambao V, Toamasina',
    plannedStart: '2026-12-01',
    plannedEnd: '2027-02-15',
    surfaceM2: 85,
    levels: 1,
    status: 'valide',
    isDemo: true,
    createdAt: '2026-10-25',
  },
  {
    id: 'd3a20000-0000-4000-8000-000000000004',
    reference: 'P-2026-004',
    name: 'Clôture et portail',
    type: 'construction_neuve',
    clientId: 'd3a10000-0000-4000-8000-000000000002',
    siteAddress: 'Immeuble Zital, Ankorondrano, Antananarivo',
    status: 'brouillon',
    isDemo: true,
    createdAt: '2026-11-10',
  },
]

function nextReference(): string {
  const year = new Date().getFullYear()
  const count = projects.filter((p) => p.reference.startsWith(`P-${year}-`)).length + 1
  return `P-${year}-${String(count).padStart(3, '0')}`
}

/** Un compte « client » ne voit que les projets de son client. */
const ownOnly = (p: Project): boolean => {
  const u = session.get()
  return u?.role !== 'client' || p.clientId === u.clientId
}

const mockProjectsService: ProjectsService = {
  async list(query: ProjectQuery = {}): Promise<Project[]> {
    await delay()
    const needle = query.search ? normalize(query.search.trim()) : ''
    return projects
      .filter(ownOnly)
      .filter((p) => query.includeArchived || p.status !== 'archive')
      .filter((p) => !query.status || p.status === query.status)
      .filter((p) => !query.clientId || p.clientId === query.clientId)
      .filter((p) => !needle || [p.name, p.reference, p.siteAddress].some((v) => normalize(v).includes(needle)))
      .sort((a, b) => b.reference.localeCompare(a.reference))
  },

  async get(id: string): Promise<Project | null> {
    await delay(150)
    const found = projects.find((p) => p.id === id)
    return found && ownOnly(found) ? found : null
  },

  async create(input: ProjectInput): Promise<Project> {
    await delay()
    const project: Project = {
      ...input,
      id: crypto.randomUUID(),
      reference: nextReference(),
      status: 'brouillon',
      isDemo: false,
      createdAt: today(),
    }
    projects = [...projects, project]
    return project
  },

  async update(id: string, input: ProjectInput): Promise<Project> {
    await delay()
    const current = projects.find((p) => p.id === id)
    if (!current) throw new Error('Projet introuvable')
    const updated: Project = { ...current, ...input }
    projects = projects.map((p) => (p.id === id ? updated : p))
    return updated
  },

  /** Les dates réelles suivent le statut : début au passage « en cours », fin à « terminé ». */
  async setStatus(id: string, status: ProjectStatus): Promise<Project> {
    await delay()
    const current = projects.find((p) => p.id === id)
    if (!current) throw new Error('Projet introuvable')
    const updated: Project = { ...current, status }
    if (status === 'en_cours' || status === 'termine') updated.actualStart ??= today()
    if (status === 'termine') updated.actualEnd = today()
    else updated.actualEnd = undefined
    projects = projects.map((p) => (p.id === id ? updated : p))
    return updated
  },
}

/** Serveur Laravel si VITE_API_URL est renseignée, sinon service simulé en mémoire. */
export const projectsService: ProjectsService = isApiMode ? apiProjectsService : mockProjectsService