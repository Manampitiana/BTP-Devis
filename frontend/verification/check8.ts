// Vérifie les services qui parlent à l'API Laravel (apiAuth, apiClients, apiAudit) avec un faux serveur :
// jeton Bearer, formes de réponse, erreurs en français, déconnexion sur 401. Aucun vrai réseau.
;(globalThis as any).window = globalThis
;(globalThis as any).sessionStorage = { _s: {} as Record<string, string>, getItem(k: string) { return this._s[k] ?? null }, setItem(k: string, v: string) { this._s[k] = v }, removeItem(k: string) { delete this._s[k] } }
import { api, ApiError, configureApi, setUnauthorizedHandler, tokenStore } from '../src/services/api/httpClient'
import { apiAuthService } from '../src/services/api/apiAuth'
import { apiClientsService } from '../src/services/api/apiClients'
import { apiAuditList } from '../src/services/api/apiAudit'
import { session } from '../src/services/session'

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

const apiUser = (over: Record<string, unknown> = {}) => ({
  id: '7', name: 'Hery Andrianina', email: 'admin@exemple.mg', role: 'admin', active: true, clientId: null, isDemo: true,
  mustChangePassword: false, createdAt: '2026-11-26', lastLoginAt: null, ...over,
})
const refused = async (label: string, fn: () => Promise<unknown>, status: number, message?: string) => {
  try { await fn(); eq(label, 'autorisé', 'refusé') } catch (e) {
    const err = e as ApiError
    eq(label, [err instanceof ApiError, err.status, message === undefined ? true : err.message === message], [true, status, true])
  }
}

async function main() {
  // --- connexion ---
  handler = () => ({ status: 200, body: { data: { token: 'tok-1', user: apiUser() } } })
  const u = await apiAuthService.login('  admin@exemple.mg ', 'demo1234')
  eq('connexion : jeton gardé', tokenStore.get(), 'tok-1')
  eq('connexion : session posée pour les écrans', session.get()?.email, 'admin@exemple.mg')
  eq('connexion : null devient absent (clientId, lastLoginAt)', [u.clientId, u.lastLoginAt], [undefined, undefined])
  eq('connexion : e-mail nettoyé, mot de passe tel quel', calls[0].body, { email: 'admin@exemple.mg', password: 'demo1234' })
  eq('connexion : aucun jeton envoyé', calls[0].auth, null)
  eq('connexion : bonne adresse', [calls[0].method, calls[0].url], ['POST', 'http://api.test/api/v1/auth/login'])

  // --- jeton envoyé ensuite ---
  handler = () => ({ status: 200, body: { data: [apiUser()] } })
  await apiAuthService.listUsers()
  eq('liste des comptes : jeton Bearer envoyé', calls.at(-1)!.auth, 'Bearer tok-1')

  // --- échecs de connexion : sans jeton, sans déclencher la déconnexion automatique ---
  let loggedOut = 0
  setUnauthorizedHandler(() => { loggedOut++ })
  handler = () => ({ status: 401, body: { message: 'Adresse e-mail ou mot de passe incorrect.' } })
  await refused('mauvais mot de passe : message du serveur', () => apiAuthService.login('a@b.mg', 'x'), 401, 'Adresse e-mail ou mot de passe incorrect.')
  eq('mauvais mot de passe : pas de « session expirée »', [loggedOut, tokenStore.get()], [0, 'tok-1'])
  handler = () => ({ status: 429, body: { message: 'Trop de tentatives. Réessayez dans 300 secondes.' } })
  await refused('blocage : message du serveur', () => apiAuthService.login('a@b.mg', 'x'), 429, 'Trop de tentatives. Réessayez dans 300 secondes.')

  // --- session expirée : 401 avec un jeton ---
  handler = () => ({ status: 401, body: { message: 'Unauthenticated.' } })
  await refused('jeton refusé : message français', () => apiClientsService.list(), 401, 'Votre session a expiré. Reconnectez-vous.')
  eq('jeton refusé : jeton effacé et interface prévenue', [tokenStore.get(), loggedOut], [null, 1])

  // --- restauration ---
  tokenStore.set('tok-2')
  handler = () => ({ status: 200, body: { data: apiUser({ role: 'client', clientId: 'd3a10000-0000-4000-8000-000000000003' }) } })
  const restored = await apiAuthService.restore()
  eq('restauration : profil rechargé depuis le serveur', [restored?.role, restored?.clientId, calls.at(-1)!.url], ['client', 'd3a10000-0000-4000-8000-000000000003', 'http://api.test/api/v1/auth/me'])
  tokenStore.clear()
  const before = calls.length
  eq('restauration sans jeton : aucune requête', [await apiAuthService.restore(), calls.length], [null, before])
  tokenStore.set('tok-3')
  handler = () => ({ status: 401, body: { message: 'Unauthenticated.' } })
  eq('restauration : jeton périmé', [await apiAuthService.restore(), tokenStore.get(), session.get()], [null, null, null])
  tokenStore.set('tok-4')
  handler = () => 'network'
  eq('restauration : serveur injoignable, le jeton est gardé', [await apiAuthService.restore(), tokenStore.get()], [null, 'tok-4'])

  // --- déconnexion ---
  handler = () => ({ status: 204 })
  await apiAuthService.logout()
  eq('déconnexion : jeton et session oubliés', [tokenStore.get(), session.get(), calls.at(-1)!.url], [null, null, 'http://api.test/api/v1/auth/logout'])
  tokenStore.set('tok-5')
  handler = () => 'network'
  await apiAuthService.logout()
  eq('déconnexion : même si le serveur est injoignable', tokenStore.get(), null)

  // --- comptes ---
  tokenStore.set('tok-6')
  handler = () => ({ status: 201, body: { data: apiUser({ id: '9', role: 'client', clientId: 'c-1', mustChangePassword: true }), temporaryPassword: 'Abc123def456gh' } })
  const created = await apiAuthService.createUser({ name: ' Nouvelle ', email: 'n@exemple.mg ', role: 'client', clientId: 'c-1' })
  eq('création : mot de passe provisoire remis', [created.temporaryPassword, created.mustChangePassword], ['Abc123def456gh', true])
  eq('création : corps envoyé', calls.at(-1)!.body, { name: 'Nouvelle', email: 'n@exemple.mg', role: 'client', clientId: 'c-1' })
  await apiAuthService.createUser({ name: 'Metreur', email: 'm@exemple.mg', role: 'metreur', clientId: 'reste-d-un-formulaire' })
  eq('création : le rattachement ne part que pour un compte client', (calls.at(-1)!.body as any).clientId, null)
  handler = () => ({ status: 200, body: { data: apiUser({ id: '9' }) } })
  await apiAuthService.updateUser('9', { name: 'X', email: 'x@exemple.mg', role: 'admin' })
  eq('modification : PUT sur le compte', [calls.at(-1)!.method, calls.at(-1)!.url], ['PUT', 'http://api.test/api/v1/users/9'])
  handler = () => ({ status: 200, body: { data: apiUser() } })
  await apiAuthService.setActive('9', false)
  eq('suspension : PATCH active', [calls.at(-1)!.method, calls.at(-1)!.url, calls.at(-1)!.body], ['PATCH', 'http://api.test/api/v1/users/9/active', { active: false }])

  // --- erreurs de validation (422) ---
  handler = () => ({ status: 422, body: { message: 'The given data was invalid.', errors: { email: ['Un compte utilise déjà cette adresse e-mail.'], name: ['Saisissez le nom'] } } })
  try { await apiAuthService.createUser({ name: '', email: 'a', role: 'metreur' }) } catch (e) {
    eq('422 : premier message de champ', (e as ApiError).message, 'Un compte utilise déjà cette adresse e-mail.')
    eq('422 : erreurs par champ conservées', Object.keys((e as ApiError).fieldErrors), ['email', 'name'])
  }

  // --- changement de mot de passe ---
  handler = () => ({ status: 200, body: { data: apiUser({ mustChangePassword: false }) } })
  const changed = await apiAuthService.changePassword('provisoire', 'Nouveau-mot-de-passe-77')
  eq('mot de passe : corps envoyé', calls.at(-1)!.body, { currentPassword: 'provisoire', newPassword: 'Nouveau-mot-de-passe-77' })
  eq('mot de passe : obligation levée et session mise à jour', [changed.mustChangePassword, session.get()?.mustChangePassword], [false, false])
  handler = () => ({ status: 403, body: { message: 'Vous devez changer votre mot de passe avant de continuer.', code: 'password_change_required' } })
  try { await apiClientsService.list() } catch (e) { eq('403 : code du serveur conservé', [(e as ApiError).status, (e as ApiError).code], [403, 'password_change_required']) }

  // --- clients ---
  const client = { id: 'c-1', type: 'particulier', name: 'Famille Rasoamanana', billingAddress: 'Tanambao V', archived: false, isDemo: true, createdAt: '2026-10-21' }
  handler = () => ({ status: 200, body: { data: [client] } })
  await apiClientsService.list({ search: ' société é ', type: 'entreprise', includeArchived: true })
  eq('liste clients : filtres dans l’adresse', calls.at(-1)!.url, 'http://api.test/api/v1/clients?search=soci%C3%A9t%C3%A9+%C3%A9&type=entreprise&includeArchived=true')
  await apiClientsService.list()
  eq('liste clients : sans filtre, rien dans l’adresse', calls.at(-1)!.url, 'http://api.test/api/v1/clients')
  await apiClientsService.list({ includeArchived: false, search: '  ' })
  eq('liste clients : filtres vides ignorés', calls.at(-1)!.url, 'http://api.test/api/v1/clients')
  await apiClientsService.listAllForAdmin()
  eq('tous les clients (admin) : archivés compris', calls.at(-1)!.url, 'http://api.test/api/v1/clients?includeArchived=true')
  handler = () => ({ status: 200, body: { data: client } })
  eq('fiche client', (await apiClientsService.get('c-1'))?.name, 'Famille Rasoamanana')
  handler = () => ({ status: 404, body: { message: 'No query results for model [App\\Models\\Client] c-9' } })
  eq('fiche introuvable : null, sans fuite technique', await apiClientsService.get('c-9'), null)
  handler = () => ({ status: 500, body: { message: 'SQLSTATE[HY000]: General error' } })
  await refused('erreur serveur : message générique', () => apiClientsService.get('c-1'), 500, 'Erreur du serveur. Réessayez plus tard.')
  handler = () => ({ status: 201, body: { data: client } })
  await apiClientsService.create({ type: 'particulier', name: 'A', billingAddress: 'B' })
  eq('création client : POST', [calls.at(-1)!.method, calls.at(-1)!.url], ['POST', 'http://api.test/api/v1/clients'])
  handler = () => ({ status: 200, body: { data: { ...client, archived: true } } })
  eq('archivage : PATCH et résultat', [(await apiClientsService.setArchived('c-1', true)).archived, calls.at(-1)!.method, calls.at(-1)!.url, calls.at(-1)!.body], [true, 'PATCH', 'http://api.test/api/v1/clients/c-1/archive', { archived: true }])
  handler = () => ({ status: 403, body: { message: 'This action is unauthorized.' } })
  await refused('refus : message français', () => apiClientsService.update('c-1', { type: 'particulier', name: 'A', billingAddress: 'B' }), 403, 'Accès refusé : votre profil n’a pas le droit d’effectuer cette action.')
  handler = () => ({ status: 405, body: { message: 'The DELETE method is not supported for route api/v1/clients/c-1.' } })
  await refused('méthode absente : message français', () => api.patch('/clients/c-1', {}), 405, 'Cette action n’est pas disponible.')

  // --- réseau ---
  handler = () => 'network'
  await refused('serveur injoignable', () => apiClientsService.list(), 0, 'Impossible de joindre le serveur. Vérifiez votre connexion et réessayez.')

  // --- journal ---
  handler = () => ({ status: 200, body: { data: [{ id: 'e1', at: '2026-11-26T08:00:00+00:00', userName: 'Hery', action: 'client.cree', label: 'Client X créé' }] } })
  const events = await apiAuditList()
  eq('journal : lecture, limite et forme', [events.length, calls.at(-1)!.url], [1, 'http://api.test/api/v1/audit-events?limit=500'])

  console.log(fails === 0 ? '\nTOUT EST OK' : `\n${fails} ÉCHEC(S)`)
  process.exit(fails === 0 ? 0 : 1)
}
main()