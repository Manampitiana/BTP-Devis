import type { PlanDocument, PlanMetrics } from '../lib/plan'

/** État d'un plan de niveau, tel que le serveur le renvoie. Sans plan enregistré : exists = false, revision = 0. */
export interface PlanState {
  exists: boolean
  /** Révision lue : à citer à l'enregistrement (verrou optimiste). */
  revision: number
  document: PlanDocument | null
  /** Métré calculé par le serveur à partir du dessin. */
  metrics: PlanMetrics | null
  updatedBy?: string
  updatedAt?: string
}

export interface PlanRevisionInfo {
  revision: number
  savedBy: string
  savedAt: string
  /** AAAA-MM-JJ */
  savedOn: string
  note: string | null
}

export interface PlanRevisionDetail {
  revision: number
  document: PlanDocument
  metrics: PlanMetrics
  savedBy: string
  savedAt: string
  note: string | null
}

export interface PlanSaveInput {
  /** Révision que l'on a lue (0 : aucun plan enregistré). */
  baseRevision: number
  document: PlanDocument
  note?: string
}

/** Quelqu'un d'autre a enregistré ce plan depuis la lecture : il faut le recharger, rien n'a été écrasé. */
export class PlanConflictError extends Error {
  constructor(message = 'Ce plan a été modifié par quelqu’un d’autre depuis votre lecture : rechargez-le avant d’enregistrer.') {
    super(message)
    this.name = 'PlanConflictError'
  }
}

/** Contrat commun au service simulé et au service qui parle à l'API Laravel. */
export interface PlansService {
  get(levelId: string): Promise<PlanState>
  /** Refusé (422) si le plan est invalide, (conflit) si la révision lue n'est plus la dernière. */
  save(levelId: string, input: PlanSaveInput): Promise<PlanState>
  revisions(levelId: string): Promise<PlanRevisionInfo[]>
  revision(levelId: string, revision: number): Promise<PlanRevisionDetail>
}