export type ProjectType = 'construction_neuve' | 'renovation' | 'extension'

/** Annexe B du cahier des charges. */
export type ProjectStatus = 'brouillon' | 'etude' | 'valide' | 'en_cours' | 'suspendu' | 'termine' | 'archive'

export interface Project {
  id: string
  /** Référence unique, générée par le système (P-2026-001). */
  reference: string
  name: string
  type: ProjectType
  description?: string
  clientId: string
  siteAddress: string
  /** Dates au format AAAA-MM-JJ. Les dates réelles sont posées par les changements de statut. */
  plannedStart?: string
  plannedEnd?: string
  actualStart?: string
  actualEnd?: string
  surfaceM2?: number
  levels?: number
  manager?: string
  status: ProjectStatus
  isDemo: boolean
  createdAt: string
}

export type ProjectInput = Omit<
  Project,
  'id' | 'reference' | 'status' | 'actualStart' | 'actualEnd' | 'isDemo' | 'createdAt'
>

export interface ProjectQuery {
  search?: string
  status?: ProjectStatus
  clientId?: string
  includeArchived?: boolean
}

/** Contrat commun au service simulé et au service qui parle à l'API Laravel. */
export interface ProjectsService {
  list(query?: ProjectQuery): Promise<Project[]>
  get(id: string): Promise<Project | null>
  create(input: ProjectInput): Promise<Project>
  update(id: string, input: ProjectInput): Promise<Project>
  /** Les dates réelles suivent le statut : début au passage « en cours », fin à « terminé ». */
  setStatus(id: string, status: ProjectStatus): Promise<Project>
}