/**
 * Service Devis : simulé en mémoire, ou branché sur l'API Laravel (/api/v1/estimates) quand VITE_API_URL est
 * renseignée. Même contrat dans les deux cas. Les identifiants de démonstration sont ceux du seeder Laravel
 * (DemoEstimatesSeeder).
 *
 * Le service simulé applique ici les règles comme le fait le serveur.
 * Règles appliquées ici comme le fera le serveur : seul un brouillon est modifiable,
 * les transitions sont contrôlées, et l'envoi exige un devis complet.
 */
import { DEFAULT_TOTALS_PARAMS } from '../lib/money'
import { checkBeforeSubmit, copyAsNewVersion, isEditable, latestVersion, TRANSITIONS } from '../lib/estimates'
import type { Estimate, EstimateCreateInput, EstimateLine, EstimateSection, EstimateStatus, EstimatesService, EstimateVersion, EstimateVersionPatch } from '../types/estimate'
import { apiEstimatesService } from './api/apiEstimates'
import { isApiMode } from './api/httpClient'
import { auditService } from './audit'
import { projectsService } from './projects'
import { assertCan, session } from './session'

const delay = (ms = 250) => new Promise<void>((resolve) => window.setTimeout(resolve, ms))
const today = () => new Date().toISOString().slice(0, 10)
const CURRENT_USER = 'Utilisateur démo'

const line = (id: string, designation: string, unit: EstimateLine['unit'], quantity: number, unitPrice: number, category: EstimateLine['category']): EstimateLine => ({
  id,
  designation,
  unit,
  quantity,
  unitPrice,
  category,
  source: 'manual',
})

const sections = (suffix: string, concreteQty: number): EstimateSection[] => [
  {
    id: `s1-${suffix}`,
    name: 'GO, Gros œuvre',
    lines: [
      line(`l1-${suffix}`, 'Dalle béton armé', 'm3', concreteQty, 420000, 'materiaux'),
      line(`l2-${suffix}`, 'Main-d’œuvre maçonnerie', 'j', 20, 25000, 'main_oeuvre'),
    ],
  },
  {
    id: `s2-${suffix}`,
    name: 'RV, Revêtements',
    lines: [
      line(`l3-${suffix}`, 'Carrelage 60 × 60, fourniture', 'm2', 48, 45000, 'materiaux'),
      line(`l4-${suffix}`, 'Pose de carrelage', 'm2', 48, 12000, 'main_oeuvre'),
    ],
  },
  {
    id: `s3-${suffix}`,
    name: 'Transport',
    lines: [line(`l5-${suffix}`, 'Livraison des matériaux', 'forfait', 1, 350000, 'transport')],
  },
]

let estimates: Estimate[] = [
  {
    id: 'd3ad0000-0000-4000-8000-000000000001',
    projectId: 'd3a20000-0000-4000-8000-000000000001',
    number: 'D-2026-001',
    title: 'Gros œuvre et revêtements',
    isDemo: true,
    createdAt: '2026-10-18',
    versions: [
      {
        id: 'd3ae0000-0000-4000-8000-000000000011',
        number: 1,
        status: 'envoye',
        sections: sections('v1', 12.5),
        params: { overheadPct: 10, discountPct: 0, taxPct: 0 },
        validUntil: '2026-11-30',
        paymentTerms: 'Acompte à la commande, solde à la réception.',
        createdAt: '2026-10-18',
        createdBy: 'Njaka Rabe',
        issuedAt: '2026-10-20',
        issuedBy: 'Njaka Rabe',
      },
      {
        id: 'd3ae0000-0000-4000-8000-000000000012',
        number: 2,
        status: 'brouillon',
        sections: sections('v2', 14),
        params: { overheadPct: 10, discountPct: 0, taxPct: 0 },
        validUntil: '2026-12-31',
        paymentTerms: 'Acompte à la commande, solde à la réception.',
        createdAt: '2026-11-15',
        createdBy: 'Njaka Rabe',
      },
    ],
  },
  {
    id: 'd3ad0000-0000-4000-8000-000000000002',
    projectId: 'd3a20000-0000-4000-8000-000000000002',
    number: 'D-2026-002',
    title: 'Extension, première estimation',
    isDemo: true,
    createdAt: '2026-11-12',
    versions: [
      {
        id: 'd3ae0000-0000-4000-8000-000000000021',
        number: 1,
        status: 'brouillon',
        sections: [],
        params: { ...DEFAULT_TOTALS_PARAMS },
        createdAt: '2026-11-12',
        createdBy: 'Njaka Rabe',
      },
    ],
  },
  {
    id: 'd3ad0000-0000-4000-8000-000000000003',
    projectId: 'd3a20000-0000-4000-8000-000000000003',
    number: 'D-2026-003',
    title: 'Rénovation maison Tanambao',
    isDemo: true,
    createdAt: '2026-10-26',
    versions: [
      {
        id: 'd3ae0000-0000-4000-8000-000000000031',
        number: 1,
        status: 'accepte',
        sections: [
          {
            id: 's1-e3',
            name: 'Rénovation',
            lines: [
              line('l1-e3', 'Réfection de la toiture', 'forfait', 1, 4200000, 'materiaux'),
              line('l2-e3', 'Plomberie, reprise du réseau', 'forfait', 1, 1500000, 'sous_traitance'),
              line('l3-e3', 'Revêtements de sol', 'm2', 85, 38000, 'materiaux'),
            ],
          },
        ],
        params: { overheadPct: 10, discountPct: 0, taxPct: 0 },
        validUntil: '2026-12-15',
        paymentTerms: 'Acompte à la commande, paiements échelonnés, solde à la réception.',
        createdAt: '2026-10-26',
        createdBy: 'Njaka Rabe',
        issuedAt: '2026-10-28',
        issuedBy: 'Njaka Rabe',
        respondedAt: '2026-11-05',
      },
    ],
  },
]

/**
 * Un compte « client » ne voit que les devis de ses projets, et seulement les versions déjà émises :
 * jamais un brouillon ni une version en cours de validation.
 */
async function restrictForClient(list: Estimate[]): Promise<Estimate[]> {
  const user = session.get()
  if (user?.role !== 'client') return list
  const ownProjects = new Set((await projectsService.list({ includeArchived: true })).map((p) => p.id))
  return list
    .filter((e) => ownProjects.has(e.projectId))
    .flatMap((e) => {
      const issued = e.versions.filter((v) => v.status !== 'brouillon' && v.status !== 'en_validation')
      return issued.length > 0 ? [{ ...e, versions: issued }] : []
    })
}

function find(id: string): Estimate {
  const e = estimates.find((x) => x.id === id)
  if (!e) throw new Error('Devis introuvable')
  return e
}

function replaceVersion(e: Estimate, version: EstimateVersion): Estimate {
  const next = { ...e, versions: e.versions.map((v) => (v.id === version.id ? version : v)) }
  estimates = estimates.map((x) => (x.id === e.id ? next : x))
  return next
}

const mockEstimatesService: EstimatesService = {
  async list(): Promise<Estimate[]> {
    await delay()
    const all = [...estimates].sort((a, b) => b.number.localeCompare(a.number))
    return restrictForClient(all)
  },

  async get(id: string): Promise<Estimate | null> {
    await delay(150)
    const found = estimates.find((e) => e.id === id)
    return found ? ((await restrictForClient([found]))[0] ?? null) : null
  },

  async create(input: EstimateCreateInput): Promise<Estimate> {
    assertCan('creer', 'estimates')
    await delay()
    const year = new Date().getFullYear()
    const count = estimates.filter((e) => e.number.startsWith(`D-${year}-`)).length + 1
    const estimate: Estimate = {
      id: crypto.randomUUID(),
      projectId: input.projectId,
      number: `D-${year}-${String(count).padStart(3, '0')}`,
      title: input.title.trim(),
      isDemo: false,
      createdAt: today(),
      versions: [
        {
          id: crypto.randomUUID(),
          number: 1,
          status: 'brouillon',
          sections: input.sections ?? [],
          params: { ...DEFAULT_TOTALS_PARAMS },
          createdAt: today(),
          createdBy: CURRENT_USER,
        },
      ],
    }
    estimates = [...estimates, estimate]
    return estimate
  },

  /** Enregistre le contenu d'un brouillon. Refusé pour toute version figée. */
  async saveVersion(estimateId: string, versionId: string, patch: EstimateVersionPatch): Promise<Estimate> {
    assertCan('modifier', 'estimates')
    await delay()
    const e = find(estimateId)
    const v = e.versions.find((x) => x.id === versionId)
    if (!v) throw new Error('Version introuvable')
    if (!isEditable(v.status)) throw new Error('Cette version est verrouillée : créez une nouvelle version pour la modifier.')
    return replaceVersion(e, { ...v, ...patch })
  },

  async setStatus(estimateId: string, versionId: string, status: EstimateStatus): Promise<Estimate> {
    // Soumettre et suivre la réponse du client : modifier. Valider, émettre, renvoyer, annuler : valider.
    assertCan(status === 'en_validation' || status === 'accepte' || status === 'refuse' || status === 'expire' ? 'modifier' : 'valider', 'estimates')
    await delay()
    const e = find(estimateId)
    const v = e.versions.find((x) => x.id === versionId)
    if (!v) throw new Error('Version introuvable')
    if (!TRANSITIONS[v.status].includes(status)) throw new Error('Ce changement de statut n’est pas autorisé.')

    if (status === 'en_validation' || status === 'envoye') {
      const problems = checkBeforeSubmit(v)
      if (problems.length) throw new Error(`Le devis n’est pas prêt : ${problems.join(' ')}`)
    }

    const updated: EstimateVersion = { ...v, status }
    if (status === 'envoye') {
      updated.issuedAt = today()
      updated.issuedBy = CURRENT_USER
    }
    if (status === 'accepte' || status === 'refuse' || status === 'expire' || status === 'annule') updated.respondedAt = today()
    const result = replaceVersion(e, updated)
    auditService.record('devis.statut', `Devis ${e.number}, version ${v.number}, passé au statut « ${status} »`, e.number)
    return result
  },

  async createVersion(estimateId: string): Promise<Estimate> {
    assertCan('creer', 'estimates')
    await delay()
    const e = find(estimateId)
    const latest = latestVersion(e)
    if (latest.status === 'brouillon' || latest.status === 'en_validation') {
      throw new Error('La version courante est encore en cours de rédaction.')
    }
    const copy = copyAsNewVersion(latest, latest.number + 1, CURRENT_USER, today())
    const next = { ...e, versions: [...e.versions, copy] }
    estimates = estimates.map((x) => (x.id === e.id ? next : x))
    return next
  },
}

/** Serveur Laravel si VITE_API_URL est renseignée, sinon service simulé en mémoire. */
export const estimatesService: EstimatesService = isApiMode ? apiEstimatesService : mockEstimatesService