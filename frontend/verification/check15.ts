// Vérifie le service Dépenses branché sur l'API Laravel (apiExpenses) avec un faux serveur : adresses, corps envoyés
// (jamais un identifiant ni un auteur), formes de réponse, erreurs en français, suppression 204. Aucun vrai réseau.
;(globalThis as any).window = globalThis
;(globalThis as any).sessionStorage = { _s: {} as Record<string, string>, getItem(k: string) { return this._s[k] ?? null }, setItem(k: string, v: string) { this._s[k] = v }, removeItem(k: string) { delete this._s[k] } }
import { ApiError, configureApi, tokenStore } from '../src/services/api/httpClient'
import { apiExpensesService } from '../src/services/api/apiExpenses'
import type { Expense } from '../src/types/expense'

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


const PRJ = 'd3a20000-0000-4000-8000-000000000003'
const X1 = 'd3b30000-0000-4000-8000-000000000001'
const expense: Expense = {
  id: X1, projectId: PRJ, category: 'materiaux', lot: 'Rénovation', label: 'Tôles et charpente, acompte fournisseur', amount: 2500000, date: '2026-11-08',
  supplier: 'Quincaillerie démo B', reference: 'FA-114', state: 'depense', recordedBy: 'Njaka Rabe', recordedAt: '2026-11-08', isDemo: true,
}

async function main() {
  handler = () => ({ status: 200, body: { data: [expense] } })
  const all = await apiExpensesService.listAll()
  eq('toutes : adresse et jeton', [last().method, last().url, last().auth], ['GET', `${BASE}/expenses`, 'Bearer tok-1'])
  eq('toutes : contenu', all[0].id, X1)
  await apiExpensesService.list(PRJ)
  eq('par projet : adresse', last().url, `${BASE}/projects/${PRJ}/expenses`)

  // --- création : le projet vient de l'adresse, jamais du corps ---
  handler = () => ({ status: 201, body: { data: expense } })
  await apiExpensesService.create({ projectId: PRJ, category: 'materiaux', lot: undefined, label: 'Ciment', amount: 600000, date: '2026-12-05', state: 'engage', supplier: undefined, reference: undefined, note: undefined })
  eq('création : adresse', [last().method, last().url], ['POST', `${BASE}/projects/${PRJ}/expenses`])
  eq('création : corps (ni projet, ni auteur, ni identifiant)', last().body, { label: 'Ciment', category: 'materiaux', amount: 600000, date: '2026-12-05', state: 'engage' })
  handler = () => ({ status: 422, body: { message: 'x', errors: { projectId: ['Ce projet est archivé : on ne modifie plus ses dépenses.'] } } })
  await refused('création : projet archivé refusé par le serveur', () => apiExpensesService.create({ projectId: PRJ, category: 'materiaux', label: 'Ciment', amount: 1, date: '2026-12-05', state: 'depense' }), 422, 'Ce projet est archivé : on ne modifie plus ses dépenses.')

  // --- modification ---
  handler = () => ({ status: 200, body: { data: { ...expense, state: 'engage' } } })
  const updated = await apiExpensesService.update(X1, { projectId: PRJ, category: 'materiaux', label: 'Tôles', amount: 2500000, date: '2026-11-08', state: 'engage' })
  eq('modification : adresse et corps', [last().method, last().url, last().body], ['PUT', `${BASE}/expenses/${X1}`, { label: 'Tôles', category: 'materiaux', amount: 2500000, date: '2026-11-08', state: 'engage' }])
  eq('modification : réponse', updated.state, 'engage')
  handler = () => ({ status: 403, body: { message: DENIED } })
  await refused('modification : refus de droit (403)', () => apiExpensesService.update(X1, { projectId: PRJ, category: 'materiaux', label: 'Tôles', amount: 1, date: '2026-11-08', state: 'depense' }), 403, DENIED)

  // --- retrait : le serveur répond 204 sans contenu ---
  handler = () => ({ status: 204, body: undefined })
  await apiExpensesService.remove(X1)
  eq('retrait : adresse', [last().method, last().url], ['DELETE', `${BASE}/expenses/${X1}`])

  console.log(fails === 0 ? '\nTOUT EST OK' : `\n${fails} ÉCHEC(S)`)
  process.exit(fails === 0 ? 0 : 1)
}
main()