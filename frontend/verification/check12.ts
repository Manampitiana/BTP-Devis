// Vérifie le service Métré branché sur l'API Laravel (apiMetre) avec un faux serveur : adresses, corps envoyés
// (jamais le résultat du calcul), formes de réponse, erreurs en français. Vérifie aussi que le calcul du
// frontend (aperçu) donne les mêmes valeurs que le serveur sur les pièces de démonstration. Aucun vrai réseau.
;(globalThis as any).window = globalThis
;(globalThis as any).sessionStorage = { _s: {} as Record<string, string>, getItem(k: string) { return this._s[k] ?? null }, setItem(k: string, v: string) { this._s[k] = v }, removeItem(k: string) { delete this._s[k] } }
import { ApiError, configureApi, tokenStore } from '../src/services/api/httpClient'
import { apiMetreService } from '../src/services/api/apiMetre'
import { computeMetre, initialStatus } from '../src/lib/metre'
import type { MetreInputs, MetreLineInput, MetreMethod } from '../src/types/metre'
import type { Room } from '../src/types/structure'
import type { Unit } from '../src/lib/units'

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

const P = 'd3a20000-0000-4000-8000-000000000001'
const R1 = 'd3a40000-0000-4000-8000-000000000001'
const R2 = 'd3a40000-0000-4000-8000-000000000002'
const W3 = 'd3a90000-0000-4000-8000-000000000003'
const W4 = 'd3a90000-0000-4000-8000-000000000004'
const L1 = 'd3ac0000-0000-4000-8000-000000000001'

const serverLine = {
  id: L1, projectId: P, workItemId: W3, roomId: R1, method: 'room_floor_area', inputs: {},
  result: { value: 30.72, unit: 'm2', formula: 'L × l', params: { L: 6.4, l: 4.8 }, status: 'calculee', manual: false },
  status: 'calculee', recordedBy: 'Njaka Rabe', recordedAt: '2026-10-14',
}
const input: MetreLineInput = {
  projectId: P, workItemId: W3, roomId: R1, method: 'room_floor_area', inputs: {},
  // Aperçu calculé dans le navigateur : ne doit jamais partir vers le serveur.
  result: { value: 999, unit: 'm2', formula: 'truquée', params: {}, status: 'calculee', manual: false },
  status: 'validee', note: 'Une note',
}

async function main() {
  // --- service HTTP ---
  handler = () => ({ status: 200, body: { data: [serverLine] } })
  const lines = await apiMetreService.list(P)
  eq('liste : lignes du projet', [lines.length, last().method, last().url, last().auth], [1, 'GET', `${BASE}/projects/${P}/metre-lines`, 'Bearer tok-1'])

  handler = () => ({ status: 201, body: { data: serverLine } })
  const created = await apiMetreService.create(input)
  eq('création : le résultat vient du serveur', created.result.value, 30.72)
  eq('création : POST sur le projet', [last().method, last().url], ['POST', `${BASE}/projects/${P}/metre-lines`])
  eq('création : le résultat de l’aperçu ne part pas', 'result' in (last().body as object), false)
  eq('création : le projet et l’auteur ne sont pas dans le corps', ['projectId' in (last().body as object), 'recordedBy' in (last().body as object)], [false, false])
  eq('création : corps envoyé', last().body, { workItemId: W3, method: 'room_floor_area', roomId: R1, inputs: {}, note: 'Une note', status: 'validee' })

  handler = () => ({ status: 200, body: { data: serverLine } })
  await apiMetreService.update(L1, { ...input, roomId: undefined, method: 'manual', inputs: { value: 2.5 } })
  eq('modification : PUT', [last().method, last().url], ['PUT', `${BASE}/metre-lines/${L1}`])
  eq('modification : saisie manuelle sans pièce', last().body, { workItemId: W3, method: 'manual', inputs: { value: 2.5 }, note: 'Une note', status: 'validee' })

  handler = () => ({ status: 204 })
  eq('suppression sans retour', await apiMetreService.remove(L1), undefined)
  eq('suppression : DELETE', [last().method, last().url], ['DELETE', `${BASE}/metre-lines/${L1}`])

  // --- erreurs du serveur ---
  handler = () => ({ status: 422, body: { message: 'x', errors: { roomId: ['Les ouvertures dépassent la surface du mur'] } } })
  await refused('ouvertures trop grandes', () => apiMetreService.create(input), 422, 'Les ouvertures dépassent la surface du mur')
  handler = () => ({ status: 422, body: { message: 'x', errors: { workItemId: ['L’unité du calcul ne correspond pas à celle de l’ouvrage'] } } })
  await refused('unité différente de celle de l’ouvrage', () => apiMetreService.create(input), 422, 'L’unité du calcul ne correspond pas à celle de l’ouvrage')
  handler = () => ({ status: 422, body: { message: 'x', errors: { 'inputs.length': ['Longueur doit être supérieur à 0'] } } })
  await refused('dimension invalide', () => apiMetreService.create(input), 422, 'Longueur doit être supérieur à 0')
  handler = () => ({ status: 403, body: { message: 'Cette mesure est validée : seule une personne autorisée peut la modifier ou la supprimer.' } })
  await refused('mesure validée verrouillée', () => apiMetreService.update(L1, input), 403, 'Cette mesure est validée : seule une personne autorisée peut la modifier ou la supprimer.')
  handler = () => ({ status: 403, body: { message: 'Seules les personnes autorisées peuvent valider ou rejeter une mesure.' } })
  await refused('validation réservée', () => apiMetreService.update(L1, input), 403, 'Seules les personnes autorisées peuvent valider ou rejeter une mesure.')
  handler = () => ({ status: 403, body: { message: 'This action is unauthorized.' } })
  await refused('profil sans droit (message technique remplacé)', () => apiMetreService.list(P), 403, DENIED)
  handler = () => ({ status: 404, body: { message: 'No query results' } })
  await refused('ligne introuvable', () => apiMetreService.remove(L1), 404, 'Élément introuvable.')
  handler = () => 'network'
  await refused('serveur injoignable', () => apiMetreService.list(P), 0, 'Impossible de joindre le serveur. Vérifiez votre connexion et réessayez.')

  // --- l'aperçu du navigateur et le serveur donnent les mêmes valeurs (pièces de démonstration) ---
  const sejour: Room = {
    id: R1, projectId: P, levelId: 'l', name: 'Séjour', length: 6.4, width: 4.8, height: 2.8,
    openings: [
      { id: 'o1', label: 'Porte d’entrée', width: 0.9, height: 2.1, quantity: 1 },
      { id: 'o2', label: 'Fenêtre', width: 1.2, height: 1.2, quantity: 2 },
    ],
    source: 'releve_chantier', status: 'validee', recordedBy: 'x', recordedAt: '2026-10-12', validatedAt: '2026-10-14',
  }
  const cuisine: Room = {
    id: R2, projectId: P, levelId: 'l', name: 'Cuisine', length: 3.5, width: 3.2, height: 2.8,
    openings: [{ id: 'o3', label: 'Fenêtre', width: 1.2, height: 1.2, quantity: 1 }],
    source: 'plan', status: 'a_verifier', recordedBy: 'x', recordedAt: '2026-10-12',
  }
  type Case = [string, MetreMethod, MetreInputs, Room | undefined, Unit, boolean, number, string, string, string]
  const demo: Case[] = [
    ['ligne 1 : sol du séjour', 'room_floor_area', {}, sejour, 'm2', false, 30.72, 'L × l', 'calculee', 'calculee'],
    ['ligne 2 : murs du séjour', 'room_wall_area', {}, sejour, 'm2', false, 57.95, 'P × H − ouvertures', 'calculee', 'calculee'],
    ['ligne 3 : murs de la cuisine (pièce non validée)', 'room_wall_area', {}, cuisine, 'm2', false, 36.08, 'P × H − ouvertures', 'a_verifier', 'a_verifier'],
    ['ligne 4 : mortier saisi à la main (ouvrage structurel)', 'manual', { value: 2.5 }, undefined, 'm3', true, 2.5, 'Saisie manuelle', 'a_verifier', 'a_verifier'],
    ['volume du séjour', 'room_volume', {}, sejour, 'm3', false, 86.016, 'L × l × h', 'calculee', 'calculee'],
    ['périmètre du séjour', 'room_perimeter', {}, sejour, 'm', false, 22.4, '2 × (L + l)', 'calculee', 'calculee'],
    ['dalle 3 × 2 × 0,15', 'box_volume', { length: 3, width: 2, height: 0.15 }, undefined, 'm3', false, 0.9, 'L × l × h', 'calculee', 'calculee'],
  ]
  for (const [label, method, inputs, room, unit, structural, value, formula, resultStatus, initial] of demo) {
    const out = computeMetre(method, inputs, { unit, room, structural })
    if (!out.ok) { eq(`aperçu : ${label}`, 'calcul refusé', 'calcul accepté'); continue }
    const r = out.value.result
    eq(`aperçu : ${label}`, [r.value, r.formula, r.status, initialStatus(r)], [value, formula, resultStatus, initial])
  }

  console.log(fails === 0 ? '\nTOUT EST OK' : `\n${fails} ÉCHEC(S)`)
  process.exit(fails === 0 ? 0 : 1)
}
main()