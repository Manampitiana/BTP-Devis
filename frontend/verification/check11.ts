// Vérifie les services Lots/ouvrages/recettes et Main-d'œuvre branchés sur l'API Laravel (apiWorks, apiLabor)
// avec un faux serveur : adresses, corps envoyés, formes de réponse, erreurs en français. Aucun vrai réseau.
;(globalThis as any).window = globalThis
;(globalThis as any).sessionStorage = { _s: {} as Record<string, string>, getItem(k: string) { return this._s[k] ?? null }, setItem(k: string, v: string) { this._s[k] = v }, removeItem(k: string) { delete this._s[k] } }
import { ApiError, configureApi, tokenStore } from '../src/services/api/httpClient'
import { apiWorksService } from '../src/services/api/apiWorks'
import { apiLaborService } from '../src/services/api/apiLabor'
import type { RecipeComponent, WorkItemInput } from '../src/types/works'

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

const C = 'd3a80000-0000-4000-8000-000000000004'
const W = 'd3a90000-0000-4000-8000-000000000002'
const L = 'd3ab0000-0000-4000-8000-000000000001'
const category = { id: C, code: 'GO', name: 'Gros œuvre', phase: 'gros_oeuvre', order: 4, active: true }
const item = {
  id: W, code: 'GO-01', name: 'Mortier', categoryId: C, unit: 'm3', measureMethod: 'Volume mis en œuvre, calculé à partir des dimensions validées.',
  structural: true, components: [{ id: 'c-1', materialId: 'm-1', quantityPerUnit: 250, lossPct: 0 }], recipeStatus: 'brouillon', active: true, isDemo: true,
}
const rate = { id: L, name: 'Maçon', unit: 'j', cost: 18000, price: 25000, active: true, isDemo: true, updatedAt: '2026-10-01' }

async function main() {
  // --- lots ---
  handler = () => ({ status: 200, body: { data: [category] } })
  eq('lots : liste', (await apiWorksService.listCategories()).length, 1)
  eq('lots : adresse et jeton', [last().url, last().auth], [`${BASE}/work-categories`, 'Bearer tok-1'])
  const catInput = { code: 'GO', name: 'Gros œuvre', phase: 'gros_oeuvre' as const }
  handler = () => ({ status: 201, body: { data: category } })
  await apiWorksService.createCategory(catInput)
  eq('lot : création', [last().method, last().url, last().body], ['POST', `${BASE}/work-categories`, catInput])
  handler = () => ({ status: 200, body: { data: category } })
  await apiWorksService.updateCategory(C, catInput)
  eq('lot : modification', [last().method, last().url], ['PUT', `${BASE}/work-categories/${C}`])
  eq('lot : activation sans retour', await apiWorksService.setCategoryActive(C, false), undefined)
  eq('lot : PATCH active', [last().method, last().url, last().body], ['PATCH', `${BASE}/work-categories/${C}/active`, { active: false }])
  handler = () => ({ status: 422, body: { message: 'x', errors: { code: ['Ce code de lot existe déjà.'] } } })
  await refused('lot : code déjà pris', () => apiWorksService.createCategory(catInput), 422, 'Ce code de lot existe déjà.')
  handler = () => ({ status: 403, body: { message: 'This action is unauthorized.' } })
  await refused('lot : profil sans droit', () => apiWorksService.updateCategory(C, catInput), 403, DENIED)

  // --- ouvrages : lecture ---
  handler = () => ({ status: 200, body: { data: [item] } })
  const items = await apiWorksService.listItems()
  eq('ouvrages : liste avec recette', [items.length, items[0].components.length, last().url], [1, 1, `${BASE}/work-items`])
  await apiWorksService.listItems({ search: ' Élévation ', categoryId: C, includeInactive: true })
  eq('ouvrages : filtres dans l’adresse', last().url, `${BASE}/work-items?search=%C3%89l%C3%A9vation&categoryId=${C}&includeInactive=true`)
  await apiWorksService.listItems({ search: '  ', includeInactive: false })
  eq('ouvrages : filtres vides ignorés', last().url, `${BASE}/work-items`)
  handler = () => ({ status: 200, body: { data: item } })
  eq('ouvrage : fiche', (await apiWorksService.getItem(W))?.code, 'GO-01')
  handler = () => ({ status: 404, body: { message: 'x' } })
  eq('ouvrage introuvable : null', await apiWorksService.getItem('x'), null)
  handler = () => ({ status: 403, body: { message: 'This action is unauthorized.' } })
  await refused('ouvrages : le compte client n’a pas accès (403)', () => apiWorksService.getItem(W), 403, DENIED)

  // --- ouvrages : écriture ---
  const input: WorkItemInput = { code: 'GO-01', name: 'Mortier', categoryId: C, unit: 'm3', measureMethod: 'Volume mis en œuvre, calculé à partir des dimensions validées.', structural: true }
  handler = () => ({ status: 201, body: { data: item } })
  await apiWorksService.createItem(input)
  eq('ouvrage : création', [last().method, last().url, last().body], ['POST', `${BASE}/work-items`, input])
  handler = () => ({ status: 200, body: { data: item } })
  await apiWorksService.updateItem(W, input)
  eq('ouvrage : modification', [last().method, last().url], ['PUT', `${BASE}/work-items/${W}`])
  eq('ouvrage : un champ vidé n’est pas envoyé', 'description' in (last().body as object), false)
  handler = () => ({ status: 201, body: { data: { ...item, code: 'GO-01-2' } } })
  eq('ouvrage : copie', (await apiWorksService.duplicateItem(W)).code, 'GO-01-2')
  eq('ouvrage : POST duplicate, sans corps utile', [last().method, last().url, last().body], ['POST', `${BASE}/work-items/${W}/duplicate`, {}])
  handler = () => ({ status: 200, body: { data: item } })
  eq('ouvrage : activation sans retour', await apiWorksService.setItemActive(W, true), undefined)
  eq('ouvrage : PATCH active', [last().method, last().url, last().body], ['PATCH', `${BASE}/work-items/${W}/active`, { active: true }])
  handler = () => ({ status: 422, body: { message: 'x', errors: { code: ['Ce code est déjà utilisé par un autre ouvrage.'] } } })
  await refused('ouvrage : code déjà pris', () => apiWorksService.createItem(input), 422, 'Ce code est déjà utilisé par un autre ouvrage.')
  handler = () => ({ status: 422, body: { message: 'x', errors: { categoryId: ['Ce lot est désactivé : choisissez un lot actif.'] } } })
  await refused('ouvrage : lot désactivé', () => apiWorksService.createItem(input), 422, 'Ce lot est désactivé : choisissez un lot actif.')

  // --- recettes ---
  const components: RecipeComponent[] = [
    { id: 'id-local-1', materialId: 'm-1', quantityPerUnit: 250, lossPct: 0, technicalRef: 'Dosage fictif' },
    { id: 'id-local-2', materialId: 'm-2', quantityPerUnit: 1, lossPct: 7.5 },
  ]
  handler = () => ({ status: 200, body: { data: { ...item, components } } })
  await apiWorksService.saveRecipe(W, components)
  eq('recette : PUT sur l’ouvrage', [last().method, last().url], ['PUT', `${BASE}/work-items/${W}/recipe`])
  eq('recette : les identifiants locaux ne partent pas', (last().body as any).components.some((c: any) => 'id' in c), false)
  eq('recette : corps envoyé', last().body, { components: [
    { materialId: 'm-1', quantityPerUnit: 250, lossPct: 0, technicalRef: 'Dosage fictif' },
    { materialId: 'm-2', quantityPerUnit: 1, lossPct: 7.5 },
  ] })
  await apiWorksService.saveRecipe(W, [])
  eq('recette : liste vide autorisée', last().body, { components: [] })
  handler = () => ({ status: 422, body: { message: 'x', errors: { 'components.1.materialId': ['Ce matériau est déjà dans la recette'] } } })
  await refused('recette : matériau en double', () => apiWorksService.saveRecipe(W, components), 422, 'Ce matériau est déjà dans la recette')

  handler = () => ({ status: 200, body: { data: { ...item, recipeStatus: 'validee', validatedBy: 'Hery Andrianina', validatedAt: '2026-11-27' } } })
  const validated = await apiWorksService.setRecipeStatus(W, 'validee')
  eq('recette : validation', [validated.recipeStatus, validated.validatedBy, last().method, last().url, last().body], ['validee', 'Hery Andrianina', 'PATCH', `${BASE}/work-items/${W}/recipe-status`, { status: 'validee' }])
  handler = () => ({ status: 403, body: { message: 'Seules les personnes autorisées peuvent valider une recette ou retirer sa validation.' } })
  await refused('recette : validation réservée', () => apiWorksService.setRecipeStatus(W, 'validee'), 403, 'Seules les personnes autorisées peuvent valider une recette ou retirer sa validation.')
  handler = () => ({ status: 422, body: { message: 'Une recette vide ne peut pas être validée.', errors: { status: ['Une recette vide ne peut pas être validée.'] } } })
  await refused('recette : une recette vide ne se valide pas', () => apiWorksService.setRecipeStatus(W, 'validee'), 422, 'Une recette vide ne peut pas être validée.')

  // --- main-d'œuvre ---
  handler = () => ({ status: 200, body: { data: [rate] } })
  eq('tarifs : liste', (await apiLaborService.list()).length, 1)
  eq('tarifs : adresse', last().url, `${BASE}/labor-rates`)
  await apiLaborService.list({ includeInactive: true })
  eq('tarifs : inclure les inactifs', last().url, `${BASE}/labor-rates?includeInactive=true`)
  await apiLaborService.list({ includeInactive: false })
  eq('tarifs : filtre faux ignoré', last().url, `${BASE}/labor-rates`)
  const rateInput = { name: 'Maçon', unit: 'j' as const, cost: 18000, price: 25000 }
  handler = () => ({ status: 201, body: { data: rate } })
  eq('tarif : création', (await apiLaborService.create(rateInput)).price, 25000)
  eq('tarif : POST et corps', [last().method, last().url, last().body], ['POST', `${BASE}/labor-rates`, rateInput])
  handler = () => ({ status: 200, body: { data: rate } })
  await apiLaborService.update(L, rateInput)
  eq('tarif : modification', [last().method, last().url], ['PUT', `${BASE}/labor-rates/${L}`])
  eq('tarif : activation sans retour', await apiLaborService.setActive(L, false), undefined)
  eq('tarif : PATCH active', [last().method, last().url, last().body], ['PATCH', `${BASE}/labor-rates/${L}/active`, { active: false }])
  handler = () => ({ status: 422, body: { message: 'x', errors: { price: ['Montant invalide'] } } })
  await refused('tarif : montant invalide', () => apiLaborService.create({ ...rateInput, price: 0 }), 422, 'Montant invalide')
  handler = () => ({ status: 403, body: { message: 'Accès refusé : votre profil n’a pas le droit d’effectuer cette action.' } })
  await refused('tarif : profil sans droit', () => apiLaborService.update(L, rateInput), 403, DENIED)
  handler = () => 'network'
  await refused('serveur injoignable', () => apiLaborService.list(), 0, 'Impossible de joindre le serveur. Vérifiez votre connexion et réessayez.')

  console.log(fails === 0 ? '\nTOUT EST OK' : `\n${fails} ÉCHEC(S)`)
  process.exit(fails === 0 ? 0 : 1)
}
main()