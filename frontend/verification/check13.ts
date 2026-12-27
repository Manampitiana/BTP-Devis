// Vérifie le service Devis branché sur l'API Laravel (apiEstimates) avec un faux serveur : adresses, corps envoyés
// (jamais un identifiant de ligne ni un total), formes de réponse, 404 → null, erreurs en français. Vérifie aussi que
// le calcul des totaux du frontend donne les valeurs de référence du devis de démonstration. Aucun vrai réseau.
;(globalThis as any).window = globalThis
;(globalThis as any).sessionStorage = { _s: {} as Record<string, string>, getItem(k: string) { return this._s[k] ?? null }, setItem(k: string, v: string) { this._s[k] = v }, removeItem(k: string) { delete this._s[k] } }
import { ApiError, configureApi, tokenStore } from '../src/services/api/httpClient'
import { apiEstimatesService } from '../src/services/api/apiEstimates'
import { versionTotals } from '../src/lib/estimates'
import type { Estimate, EstimateVersion } from '../src/types/estimate'

let fails = 0
const eq = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) fails++
  console.log(ok ? 'OK  ' : 'FAIL', label, ok ? '' : `\n     obtenu ${JSON.stringify(got)}\n     attendu ${JSON.stringify(want)}`)
}

interface Call { method: string; url: string; auth: string | null; body: unknown }
const calls: Call[] = []
type Handler = (call: Call) => { status: number; body?: unknown } | 'network'
let handler: Handler = () => ({ status: 200, body: {} })
const last = () => calls[calls.length - 1]

configureApi({
  baseUrl: 'http://api.test/api/v1',
  fetchImpl: (async (input: any, init: any) => {
    const headers = (init.headers ?? {}) as Record<string, string>
    const call: Call = { method: init.method, url: String(input), auth: headers.Authorization ?? null, body: init.body ? JSON.parse(init.body) : undefined }
    calls.push(call)
    const out = handler(call)
    if (out === 'network') throw new TypeError('fetch failed')
    return new Response(out.body === undefined ? null : JSON.stringify(out.body), { status: out.status })
  }) as typeof fetch,
})
tokenStore.set('tok-1')

const refused = async (label: string, fn: () => Promise<unknown>, status: number, message?: string) => {
  try { await fn(); eq(label, 'autorisé', 'refusé') } catch (e) {
    const err = e as ApiError
    eq(label, [err instanceof ApiError, err.status, message === undefined ? true : err.message === message], [true, status, true])
  }
}
const DENIED = 'Accès refusé : votre profil n’a pas le droit d’effectuer cette action.'
const BASE = 'http://api.test/api/v1'


const E3 = 'd3ad0000-0000-4000-8000-000000000003'
const V31 = 'd3ae0000-0000-4000-8000-000000000031'
const P3 = 'd3a20000-0000-4000-8000-000000000003'

const version: EstimateVersion = {
  id: V31, number: 1, status: 'accepte', params: { overheadPct: 10, discountPct: 0, taxPct: 0 }, createdAt: '2026-10-26', createdBy: 'Njaka Rabe',
  sections: [{ id: 's1', name: 'Rénovation', lines: [
    { id: 'l1', designation: 'Réfection de la toiture', unit: 'forfait', quantity: 1, unitPrice: 4200000, category: 'materiaux', source: 'manual' },
    { id: 'l2', designation: 'Plomberie, reprise du réseau', unit: 'forfait', quantity: 1, unitPrice: 1500000, category: 'sous_traitance', source: 'manual' },
    { id: 'l3', designation: 'Revêtements de sol', unit: 'm2', quantity: 85, unitPrice: 38000, category: 'materiaux', source: 'manual' },
  ] }],
}
const estimate: Estimate = { id: E3, projectId: P3, number: 'D-2026-003', title: 'Rénovation maison Tanambao', versions: [version], isDemo: true, createdAt: '2026-10-26' }

async function main() {
  // --- lecture ---
  handler = () => ({ status: 200, body: { data: [estimate] } })
  const list = await apiEstimatesService.list()
  eq('liste : adresse et jeton', [last().method, last().url, last().auth], ['GET', `${BASE}/estimates`, 'Bearer tok-1'])
  eq('liste : contenu', list[0].number, 'D-2026-003')

  handler = () => ({ status: 200, body: { data: estimate } })
  eq('détail : adresse', (await apiEstimatesService.get(E3))?.id, E3)
  eq('détail : adresse appelée', last().url, `${BASE}/estimates/${E3}`)
  handler = () => ({ status: 404, body: { message: 'Not found' } })
  eq('détail : 404 → null', await apiEstimatesService.get(E3), null)
  handler = () => ({ status: 500, body: {} })
  await refused('détail : une erreur serveur reste une erreur', () => apiEstimatesService.get(E3), 500)

  // --- création ---
  handler = () => ({ status: 201, body: { data: estimate } })
  await apiEstimatesService.create({ projectId: P3, title: 'Objet', importMetre: true })
  eq('création : adresse', [last().method, last().url], ['POST', `${BASE}/estimates`])
  eq('création : corps (import par le serveur)', last().body, { projectId: P3, title: 'Objet', importMetre: true })
  await apiEstimatesService.create({ projectId: P3, title: 'Objet', sections: version.sections })
  const created = last().body as any
  eq('création : aucun identifiant de lot ni de ligne', [Object.keys(created.sections[0]), 'id' in created.sections[0].lines[0]], [['name', 'lines'], false])
  eq('création : pas de drapeau importMetre inutile', 'importMetre' in created, false)

  // --- enregistrement : le contenu, jamais un total ni un identifiant ---
  handler = () => ({ status: 200, body: { data: estimate } })
  const withTotals = { ...version, totals: { total: 1 } } as EstimateVersion
  await apiEstimatesService.saveVersion(E3, V31, { sections: withTotals.sections, params: withTotals.params, validUntil: '2026-12-15', paymentTerms: 'Acompte' , exclusions: undefined })
  eq('enregistrement : adresse', [last().method, last().url], ['PUT', `${BASE}/estimates/${E3}/versions/${V31}`])
  const saved = last().body as any
  eq('enregistrement : clés envoyées', Object.keys(saved).sort(), ['params', 'paymentTerms', 'sections', 'validUntil'])
  eq('enregistrement : une ligne', saved.sections[0].lines[0], { designation: 'Réfection de la toiture', unit: 'forfait', quantity: 1, unitPrice: 4200000, category: 'materiaux', source: 'manual' })
  handler = () => ({ status: 422, body: { message: 'x', errors: { status: ['Cette version est verrouillée : créez une nouvelle version pour la modifier.'] } } })
  await refused('enregistrement : version figée refusée par le serveur', () => apiEstimatesService.saveVersion(E3, V31, { sections: [], params: version.params }), 422)

  // --- statuts et versions ---
  handler = () => ({ status: 200, body: { data: estimate } })
  await apiEstimatesService.setStatus(E3, V31, 'envoye')
  eq('statut : adresse et corps', [last().method, last().url, last().body], ['PATCH', `${BASE}/estimates/${E3}/versions/${V31}/status`, { status: 'envoye' }])
  await apiEstimatesService.createVersion(E3)
  eq('nouvelle version : adresse', [last().method, last().url], ['POST', `${BASE}/estimates/${E3}/versions`])
  handler = () => ({ status: 403, body: { message: DENIED } })
  await refused('statut : refus de droit (403)', () => apiEstimatesService.setStatus(E3, V31, 'envoye'), 403, DENIED)

  // --- import par le serveur ---
  handler = () => ({ status: 200, body: { data: { estimate, imported: 2, alreadyImported: 1, skipped: [{ label: 'Poteau', reason: 'Ouvrage structurel : mesure à valider' }] } } })
  const imp = await apiEstimatesService.importMetre!(E3, V31)
  eq('import : adresse', [last().method, last().url], ['POST', `${BASE}/estimates/${E3}/versions/${V31}/import-metre`])
  eq('import : résultat', [imp.imported, imp.alreadyImported, imp.skipped.length, imp.estimate.id], [2, 1, 1, E3])

  // --- les totaux du frontend = la valeur de référence du devis de démonstration ---
  eq('totaux : D-2026-003 = 9 823 000 Ar', versionTotals(version).total, 9823000)

  console.log(fails === 0 ? '\nTOUT EST OK' : `\n${fails} ÉCHEC(S)`)
  process.exit(fails === 0 ? 0 : 1)
}
main()