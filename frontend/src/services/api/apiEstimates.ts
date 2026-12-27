/**
 * Devis via l'API Laravel. Mêmes signatures que le service simulé.
 *
 * Le serveur est la référence : il attribue le numéro (D-AAAA-NNN) et tous les identifiants, recalcule les totaux,
 * contrôle les transitions de statut, refuse toute modification d'une version figée et filtre ce que chaque profil
 * voit (un compte « client » ne reçoit que les versions émises de ses projets). Ce que le navigateur envoie : le
 * contenu d'un brouillon (lots, lignes, taux, validité, conditions), jamais un total ni un identifiant de ligne.
 */
import type {
  Estimate,
  EstimateLine,
  EstimateSection,
  EstimatesService,
  EstimateVersionPatch,
  ServerMetreImport,
} from '../../types/estimate'
import { api, ApiError } from './httpClient'

const base = (id: string) => `/estimates/${encodeURIComponent(id)}`
const versionPath = (estimateId: string, versionId: string) => `${base(estimateId)}/versions/${encodeURIComponent(versionId)}`

const lineBody = (l: EstimateLine) => ({
  code: l.code,
  designation: l.designation,
  unit: l.unit,
  quantity: l.quantity,
  unitPrice: l.unitPrice,
  category: l.category,
  source: l.source,
  metreLineId: l.metreLineId,
  workItemId: l.workItemId,
  flag: l.flag,
})

/** Les identifiants de lots et de lignes ne partent pas : le serveur attribue les siens. */
const sectionsBody = (sections: readonly EstimateSection[]) => sections.map((s) => ({ name: s.name, lines: s.lines.map(lineBody) }))

export const apiEstimatesService: EstimatesService = {
  async list() {
    const res = await api.get<{ data: Estimate[] }>('/estimates')
    return res.data
  },

  /** Introuvable, ou hors de portée du profil : null (le serveur répond 404 dans les deux cas). */
  async get(id) {
    try {
      const res = await api.get<{ data: Estimate }>(base(id))
      return res.data
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null
      throw e
    }
  },

  async create(input) {
    const res = await api.post<{ data: Estimate }>('/estimates', {
      projectId: input.projectId,
      title: input.title,
      sections: input.sections ? sectionsBody(input.sections) : undefined,
      importMetre: input.importMetre ? true : undefined,
    })
    return res.data
  },

  async saveVersion(estimateId, versionId, patch: EstimateVersionPatch) {
    const res = await api.put<{ data: Estimate }>(versionPath(estimateId, versionId), {
      sections: sectionsBody(patch.sections),
      params: patch.params,
      validUntil: patch.validUntil,
      paymentTerms: patch.paymentTerms,
      exclusions: patch.exclusions,
    })
    return res.data
  },

  async setStatus(estimateId, versionId, status) {
    const res = await api.patch<{ data: Estimate }>(`${versionPath(estimateId, versionId)}/status`, { status })
    return res.data
  },

  async createVersion(estimateId) {
    const res = await api.post<{ data: Estimate }>(`${base(estimateId)}/versions`, {})
    return res.data
  },

  async importMetre(estimateId, versionId) {
    const res = await api.post<{ data: ServerMetreImport }>(`${versionPath(estimateId, versionId)}/import-metre`, {})
    return res.data
  },
}