import type { MetreResult } from '../lib/formulas'
import type { MeasurementStatus } from './structure'

export type MetreMethod =
  | 'room_floor_area'
  | 'room_wall_area'
  | 'room_volume'
  | 'room_perimeter'
  | 'rect_area'
  | 'box_volume'
  | 'manual'

/** Valeurs saisies (mètres, ou quantité pour la saisie manuelle). */
export interface MetreInputs {
  length?: number
  width?: number
  height?: number
  value?: number
}

/**
 * Une ligne de métré : quelle quantité d'un ouvrage, calculée comment.
 * La formule, les paramètres et le résultat sont conservés tels quels (cahier des charges, 6.5).
 */
export interface MetreLine {
  id: string
  projectId: string
  workItemId: string
  /** Pièce dont les dimensions ont servi au calcul, le cas échéant. */
  roomId?: string
  method: MetreMethod
  inputs: MetreInputs
  /** Instantané du calcul : il ne change pas si la pièce est modifiée ensuite. */
  result: MetreResult
  status: MeasurementStatus
  note?: string
  recordedBy: string
  recordedAt: string
  validatedBy?: string
  validatedAt?: string
}

export type MetreLineInput = Omit<MetreLine, 'id' | 'recordedBy' | 'recordedAt' | 'validatedBy' | 'validatedAt'>

/** Contrat commun au service simulé et au service qui parle à l'API Laravel. */
export interface MetreService {
  list(projectId: string): Promise<MetreLine[]>
  /**
   * Avec le serveur, le résultat du calcul et le statut initial sont recalculés côté serveur : ceux de l'aperçu
   * (`input.result`, `input.status` d'une nouvelle ligne) ne sont jamais crus.
   */
  create(input: MetreLineInput): Promise<MetreLine>
  update(id: string, input: MetreLineInput): Promise<MetreLine>
  remove(id: string): Promise<void>
}