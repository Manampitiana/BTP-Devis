// Vérifie les services Fournisseurs et Matériaux/prix branchés sur l'API Laravel (apiSuppliers, apiCatalog)
// avec un faux serveur : adresses, corps envoyés, formes de réponse, erreurs en français. Aucun vrai réseau.
;(globalThis as any).window = globalThis
;(globalThis as any).sessionStorage = { _s: {} as Record<string, string>, getItem(k: string) { return this._s[k] ?? null }, setItem(k: string, v: string) { this._s[k] = v }, removeItem(k: string) { delete this._s[k] } }
import { ApiError, configureApi, tokenStore } from '../src/services/api/httpClient'
import { apiSuppliersService } from '../src/services/api/apiSuppliers'
import { apiMaterialsService } from '../src/services/api/apiCatalog'
import type { MaterialInput, PriceInput } from '../src/types/catalog'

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

const S = 'd3a50000-0000-4000-8000-000000000001'
const M = 'd3a60000-0000-4000-8000-000000000001'
const supplier = { id: S, name: 'Quincaillerie démo A', region: 'Antananarivo', active: true, isDemo: true, createdAt: '2026-06-01' }
const material = { id: M, reference: 'MAT-001', name: 'Ciment CPJ 42,5', category: 'Liants', purchaseUnit: 'sac', useUnit: 'kg', conversions: [{ from: 'sac', to: 'kg', factor: 50 }], status: 'actif', isDemo: true, createdAt: '2026-09-01' }
const entry = { id: 'p-1', materialId: M, price: 32000, effectiveDate: '2026-11-02', supplier: 'Quincaillerie démo A', supplierId: S, region: 'Antananarivo', source: 'facture', recordedBy: 'Njaka Rabe', recordedAt: '2026-11-02' }

async function main() {
  // --- fournisseurs ---
  handler = () => ({ status: 200, body: { data: [supplier] } })
  eq('fournisseurs : liste', (await apiSuppliersService.list()).length, 1)
  eq('fournisseurs : adresse et jeton', [last().url, last().auth], ['http://api.test/api/v1/suppliers', 'Bearer tok-1'])
  await apiSuppliersService.list({ includeInactive: true })
  eq('fournisseurs : inclure les inactifs', last().url, 'http://api.test/api/v1/suppliers?includeInactive=true')
  await apiSuppliersService.list({ includeInactive: false })
  eq('fournisseurs : filtre faux ignoré', last().url, 'http://api.test/api/v1/suppliers')

  handler = () => ({ status: 200, body: { data: supplier } })
  eq('fournisseur : fiche', (await apiSuppliersService.get(S))?.name, 'Quincaillerie démo A')
  handler = () => ({ status: 404, body: { message: 'No query results for model [App\\Models\\Supplier] x' } })
  eq('fournisseur introuvable : null', await apiSuppliersService.get('x'), null)

  const input = { name: 'Nouveau', region: 'Antsirabe' }
  handler = () => ({ status: 201, body: { data: supplier } })
  await apiSuppliersService.create(input)
  eq('fournisseur : création', [last().method, last().url, last().body], ['POST', 'http://api.test/api/v1/suppliers', input])
  handler = () => ({ status: 200, body: { data: supplier } })
  await apiSuppliersService.update(S, input)
  eq('fournisseur : modification', [last().method, last().url], ['PUT', `http://api.test/api/v1/suppliers/${S}`])
  handler = () => ({ status: 200, body: { data: { ...supplier, active: false } } })
  eq('fournisseur : désactivation sans retour', await apiSuppliersService.setActive(S, false), undefined)
  eq('fournisseur : PATCH active', [last().method, last().url, last().body], ['PATCH', `http://api.test/api/v1/suppliers/${S}/active`, { active: false }])
  handler = () => ({ status: 422, body: { message: 'Un fournisseur porte déjà ce nom.', errors: { name: ['Un fournisseur porte déjà ce nom.'] } } })
  await refused('fournisseur : nom déjà pris', () => apiSuppliersService.create(input), 422, 'Un fournisseur porte déjà ce nom.')
  handler = () => ({ status: 403, body: { message: 'This action is unauthorized.' } })
  await refused('fournisseur : profil sans droit', () => apiSuppliersService.update(S, input), 403, DENIED)

  // --- matériaux : lecture ---
  handler = () => ({ status: 200, body: { data: [{ material, prices: [entry] }] } })
  const rows = await apiMaterialsService.list()
  eq('matériaux : lignes avec historique', [rows.length, rows[0].prices.length, last().url], [1, 1, 'http://api.test/api/v1/materials'])
  await apiMaterialsService.list({ search: ' Béton ', category: 'Maçonnerie', includeInactive: true })
  eq('matériaux : filtres dans l’adresse', last().url, 'http://api.test/api/v1/materials?search=B%C3%A9ton&category=Ma%C3%A7onnerie&includeInactive=true')
  await apiMaterialsService.list({ search: '   ', includeInactive: false })
  eq('matériaux : filtres vides ignorés', last().url, 'http://api.test/api/v1/materials')

  handler = () => ({ status: 200, body: { data: { material, prices: [entry] } } })
  eq('matériau : fiche', (await apiMaterialsService.get(M))?.material.reference, 'MAT-001')
  handler = () => ({ status: 404, body: { message: 'x' } })
  eq('matériau introuvable : null', await apiMaterialsService.get('x'), null)
  handler = () => ({ status: 403, body: { message: 'This action is unauthorized.' } })
  await refused('matériaux : le compte client n’a pas accès (403, pas null)', () => apiMaterialsService.get(M), 403, DENIED)

  // --- matériaux : écriture ---
  const mInput: MaterialInput = { name: 'Ciment', category: 'Liants', purchaseUnit: 'sac', useUnit: 'kg', conversions: [{ from: 'sac', to: 'kg', factor: 50 }] }
  handler = () => ({ status: 201, body: { data: material } })
  eq('matériau : création', (await apiMaterialsService.create(mInput)).reference, 'MAT-001')
  eq('matériau : POST et corps', [last().method, last().url, last().body], ['POST', 'http://api.test/api/v1/materials', mInput])
  handler = () => ({ status: 200, body: { data: material } })
  await apiMaterialsService.update(M, mInput)
  eq('matériau : modification', [last().method, last().url], ['PUT', `http://api.test/api/v1/materials/${M}`])
  eq('matériau : un champ vidé n’est pas envoyé (le serveur le met à vide)', 'specification' in (last().body as object), false)
  handler = () => ({ status: 200, body: { data: { ...material, status: 'archive' } } })
  eq('matériau : statut', (await apiMaterialsService.setStatus(M, 'archive')).status, 'archive')
  eq('matériau : PATCH status', [last().method, last().url, last().body], ['PATCH', `http://api.test/api/v1/materials/${M}/status`, { status: 'archive' }])
  handler = () => ({ status: 422, body: { message: 'x', errors: { conversions: ['Indiquez le facteur de conversion'] } } })
  await refused('matériau : facteur manquant', () => apiMaterialsService.create({ ...mInput, conversions: [] }), 422, 'Indiquez le facteur de conversion')
  handler = () => ({ status: 422, body: { message: 'x', errors: { purchaseUnit: ['Ce matériau a déjà des prix : l’unité d’achat ne peut plus changer. Créez un nouveau matériau.'] } } })
  await refused('matériau : unité d’achat verrouillée', () => apiMaterialsService.update(M, { ...mInput, purchaseUnit: 't' }), 422, 'Ce matériau a déjà des prix : l’unité d’achat ne peut plus changer. Créez un nouveau matériau.')

  // --- prix ---
  const pInput: PriceInput = { price: 32000, effectiveDate: '2026-11-02', supplierId: S, supplier: 'Nom envoyé par le formulaire', region: 'Antananarivo', source: 'facture', sourceNote: 'Facture 123' }
  handler = () => ({ status: 201, body: { data: entry } })
  eq('prix : ajout', (await apiMaterialsService.addPrice(M, pInput)).price, 32000)
  eq('prix : POST sur le matériau', [last().method, last().url], ['POST', `http://api.test/api/v1/materials/${M}/prices`])
  eq('prix : le nom du fournisseur n’est pas envoyé (le serveur le recopie)', 'supplier' in (last().body as object), false)
  eq('prix : corps envoyé', last().body, { price: 32000, effectiveDate: '2026-11-02', supplierId: S, region: 'Antananarivo', source: 'facture', sourceNote: 'Facture 123' })
  await apiMaterialsService.addPrice(M, { price: 100, effectiveDate: '2026-11-02', region: 'Antsirabe', source: 'marche' })
  eq('prix : sans fournisseur, rien n’est envoyé pour lui', ['supplierId' in (last().body as object), 'sourceNote' in (last().body as object)], [false, false])
  handler = () => ({ status: 422, body: { message: 'x', errors: { price: ['Prix invalide'] } } })
  await refused('prix : invalide', () => apiMaterialsService.addPrice(M, { ...pInput, price: 0 }), 422, 'Prix invalide')
  handler = () => ({ status: 422, body: { message: 'x', errors: { supplierId: ['Ce fournisseur n’existe pas ou n’est plus actif.'] } } })
  await refused('prix : fournisseur inactif', () => apiMaterialsService.addPrice(M, pInput), 422, 'Ce fournisseur n’existe pas ou n’est plus actif.')
  handler = () => ({ status: 403, body: { message: 'Accès refusé : votre profil n’a pas le droit d’effectuer cette action.' } })
  await refused('prix : profil sans droit', () => apiMaterialsService.addPrice(M, pInput), 403, DENIED)
  handler = () => 'network'
  await refused('serveur injoignable', () => apiMaterialsService.list(), 0, 'Impossible de joindre le serveur. Vérifiez votre connexion et réessayez.')

  console.log(fails === 0 ? '\nTOUT EST OK' : `\n${fails} ÉCHEC(S)`)
  process.exit(fails === 0 ? 0 : 1)
}
main()