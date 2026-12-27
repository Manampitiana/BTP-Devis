/** Provenance d'une dimension (cahier des charges, 5.5 et 6.5). */
export type MeasureSource = 'releve_chantier' | 'plan' | 'client' | 'estimation'

/** Annexe B : état d'une mesure. */
export type MeasurementStatus = 'brouillon' | 'calculee' | 'a_verifier' | 'validee' | 'rejetee'

export interface Level {
  id: string
  projectId: string
  name: string
  order: number
}

export interface Opening {
  id: string
  label: string
  /** Mètres. */
  width: number
  height: number
  quantity: number
}

export interface Room {
  id: string
  projectId: string
  levelId: string
  name: string
  /** Toutes les dimensions sont en mètres. */
  length: number
  width: number
  height: number
  openings: Opening[]
  source: MeasureSource
  sourceNote?: string
  status: MeasurementStatus
  /** Auteur et date de la dernière saisie. */
  recordedBy: string
  recordedAt: string
  validatedAt?: string
}

export type RoomInput = Omit<Room, 'id' | 'recordedBy' | 'recordedAt' | 'validatedAt'>

/** Contrat commun au service simulé et au service qui parle à l'API Laravel. */
export interface StructureService {
  load(projectId: string): Promise<{ levels: Level[]; rooms: Room[] }>
  createLevel(projectId: string, name: string): Promise<Level>
  updateLevel(id: string, name: string): Promise<Level>
  /** Refusé tant que le niveau contient des pièces. */
  deleteLevel(id: string): Promise<void>
  createRoom(input: RoomInput): Promise<Room>
  updateRoom(id: string, input: RoomInput): Promise<Room>
  deleteRoom(id: string): Promise<void>
}