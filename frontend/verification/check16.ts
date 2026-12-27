// Vérifie le service Organisation branché sur l'API Laravel (apiOrganization) avec un faux serveur : adresses, corps envoyés
// (le profil entier, sans isDemo), formes de réponse, erreurs en français. Aucun vrai réseau.
;(globalThis as any).window = globalThis
;(globalThis as any).sessionStorage = { _s: {} as Record<string, string>, getItem(k: string) { return this._s[k] ?? null }, setItem(k: string, v: string) { this._s[k] = v }, removeItem(k: string) { delete this._s[k] } }
import { ApiError, configureApi, tokenStore } from '../src/services/api/httpClient'
import { apiOrganizationService } from '../src/services/api/apiOrganization'
import type { Organization } from '../src/types/organization'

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


const org: Organization = { name: 'Entreprise démo BTP', address: 'Lot 000, Antananarivo', phone: '+261 20 00 000 00', email: 'contact@exemple.mg', isDemo: true }

async function main() {
  handler = () => ({ status: 200, body: { data: org } })
  const got = await apiOrganizationService.get()
  eq('lecture : adresse et jeton', [last().method, last().url, last().auth], ['GET', `${BASE}/organization`, 'Bearer tok-1'])
  eq('lecture : contenu', [got.name, got.isDemo], ['Entreprise démo BTP', true])

  handler = () => ({ status: 200, body: { data: { ...org, name: 'Entreprise Test', isDemo: false } } })
  const saved = await apiOrganizationService.update({ name: 'Entreprise Test', address: 'Lot 12', phone: undefined, email: undefined, nif: '1234567', stat: undefined, footerNote: undefined })
  eq('enregistrement : adresse et corps (sans isDemo, champs vides omis)', [last().method, last().url, last().body], ['PUT', `${BASE}/organization`, { name: 'Entreprise Test', address: 'Lot 12', nif: '1234567' }])
  eq('enregistrement : le profil n’est plus de démonstration', saved.isDemo, false)

  handler = () => ({ status: 403, body: { message: DENIED } })
  await refused('enregistrement : refus de droit (403)', () => apiOrganizationService.update({ name: 'X', address: 'Lot' }), 403, DENIED)
  handler = () => ({ status: 422, body: { message: 'x', errors: { email: ['Adresse e-mail invalide'] } } })
  await refused('enregistrement : e-mail invalide refusé par le serveur', () => apiOrganizationService.update({ name: 'Entreprise', address: 'Lot', email: 'x' }), 422, 'Adresse e-mail invalide')

  console.log(fails === 0 ? '\nTOUT EST OK' : `\n${fails} ÉCHEC(S)`)
  process.exit(fails === 0 ? 0 : 1)
}
main()