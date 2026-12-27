// Vérifie le service Plans de niveau branché sur l'API Laravel (apiPlans) avec un faux serveur : adresses, corps envoyés
// (le dessin seulement, jamais une surface), conflit de révision (409) et erreurs de plan (422). Aucun vrai réseau.
;(globalThis as any).window = globalThis
;(globalThis as any).sessionStorage = { _s: {} as Record<string, string>, getItem(k: string) { return this._s[k] ?? null }, setItem(k: string, v: string) { this._s[k] = v }, removeItem(k: string) { delete this._s[k] } }
import { ApiError, configureApi, tokenStore } from '../src/services/api/httpClient'
import { apiPlansService } from '../src/services/api/apiPlans'
import { PlanConflictError, type PlanState } from '../src/types/plan'
import { autoPlanFromRooms } from '../src/lib/plan'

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


const ok = (name: string, cond: boolean) => eq(name, cond, true)
const LV = 'd3a30000-0000-4000-8000-000000000001'
const doc = autoPlanFromRooms([{ id: 'a', name: 'Chambre', length: 4, width: 3.5, height: 2.8 }]).doc
const state: PlanState = { exists: true, revision: 1, document: doc, metrics: null, updatedBy: 'Tiana Raharison' }

async function main() {
  handler = () => ({ status: 200, body: { data: { exists: false, revision: 0, document: null, metrics: null } } })
  const none = await apiPlansService.get(LV)
  eq('lecture : adresse et jeton', [last().method, last().url, last().auth], ['GET', `${BASE}/levels/${LV}/plan`, 'Bearer tok-1'])
  eq('lecture : niveau sans plan', [none.exists, none.revision, none.document], [false, 0, null])

  handler = () => ({ status: 200, body: { data: state } })
  const saved = await apiPlansService.save(LV, { baseRevision: 0, document: doc, note: 'Plan de départ' })
  eq('enregistrement : adresse', [last().method, last().url], ['PUT', `${BASE}/levels/${LV}/plan`])
  eq('enregistrement : clés envoyées (le dessin, jamais une surface)', Object.keys(last().body as object).sort(), ['baseRevision', 'document', 'note'])
  eq('enregistrement : le dessin part tel quel', (last().body as { document: unknown }).document, doc)
  eq('enregistrement : révision renvoyée', saved.revision, 1)

  handler = () => ({ status: 409, body: { message: 'Ce plan a été modifié par quelqu’un d’autre depuis votre lecture : rechargez-le avant d’enregistrer.', currentRevision: 3 } })
  let conflict: unknown
  try { await apiPlansService.save(LV, { baseRevision: 1, document: doc }) } catch (e) { conflict = e }
  ok('conflit 409 : erreur dédiée, pas une erreur générique', conflict instanceof PlanConflictError)
  ok('conflit 409 : le message du serveur est conservé', conflict instanceof Error && conflict.message.includes('rechargez-le'))

  handler = () => ({ status: 422, body: { message: 'x', errors: { document: ['Mur w1 : épaisseur invalide (50 à 1000 mm).', 'Pièce r1 : surface inférieure à 0,5 m².'] } } })
  await refused('plan invalide 422 : toutes les erreurs du plan sont rapportées', () => apiPlansService.save(LV, { baseRevision: 0, document: doc }), 422, 'Mur w1 : épaisseur invalide (50 à 1000 mm). Pièce r1 : surface inférieure à 0,5 m².')

  handler = () => ({ status: 403, body: { message: DENIED } })
  await refused('refus de droit (403)', () => apiPlansService.save(LV, { baseRevision: 0, document: doc }), 403, DENIED)

  handler = () => ({ status: 200, body: { data: [{ revision: 2, savedBy: 'x', savedAt: '2026-12-12T09:00:00+00:00', savedOn: '2026-12-12', note: null }] } })
  const list = await apiPlansService.revisions(LV)
  eq('historique : adresse et contenu', [last().url, list[0].revision], [`${BASE}/levels/${LV}/plan/revisions`, 2])
  handler = () => ({ status: 200, body: { data: { revision: 2, document: doc, metrics: null, savedBy: 'x', savedAt: 'y', note: null } } })
  const detail = await apiPlansService.revision(LV, 2)
  eq('révision : adresse et contenu', [last().url, detail.revision], [`${BASE}/levels/${LV}/plan/revisions/2`, 2])

  console.log(fails === 0 ? '\nTOUT EST OK' : `\n${fails} ÉCHEC(S)`)
  process.exit(fails === 0 ? 0 : 1)
}
main()