// Vérifie les services Projets et Niveaux/pièces branchés sur l'API Laravel (apiProjects, apiStructure)
// avec un faux serveur : adresses, corps envoyés, formes de réponse, erreurs en français. Aucun vrai réseau.
;(globalThis as any).window = globalThis
;(globalThis as any).sessionStorage = { _s: {} as Record<string, string>, getItem(k: string) { return this._s[k] ?? null }, setItem(k: string, v: string) { this._s[k] = v }, removeItem(k: string) { delete this._s[k] } }
import { ApiError, configureApi, tokenStore } from '../src/services/api/httpClient'
import { apiProjectsService } from '../src/services/api/apiProjects'
import { apiStructureService } from '../src/services/api/apiStructure'
import type { RoomInput } from '../src/types/structure'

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

const P = 'd3a20000-0000-4000-8000-000000000001'
const project = { id: P, reference: 'P-2026-001', name: 'Maison', type: 'construction_neuve', clientId: 'c-1', siteAddress: 'Antsirabe', status: 'en_cours', isDemo: true, createdAt: '2026-09-20' }
const refused = async (label: string, fn: () => Promise<unknown>, status: number, message?: string) => {
  try { await fn(); eq(label, 'autorisé', 'refusé') } catch (e) {
    const err = e as ApiError
    eq(label, [err instanceof ApiError, err.status, message === undefined ? true : err.message === message], [true, status, true])
  }
}

async function main() {
  // --- projets : lecture ---
  handler = () => ({ status: 200, body: { data: [project] } })
  eq('liste : réponse', (await apiProjectsService.list()).length, 1)
  eq('liste : jeton Bearer et adresse sans filtre', [last().auth, last().url], ['Bearer tok-1', 'http://api.test/api/v1/projects'])
  await apiProjectsService.list({ search: ' Rénovation ', status: 'etude', clientId: 'c-1', includeArchived: true })
  eq('liste : filtres dans l’adresse', last().url, 'http://api.test/api/v1/projects?search=R%C3%A9novation&status=etude&clientId=c-1&includeArchived=true')
  await apiProjectsService.list({ includeArchived: false, search: '   ' })
  eq('liste : filtres vides ignorés', last().url, 'http://api.test/api/v1/projects')

  handler = () => ({ status: 200, body: { data: project } })
  eq('fiche', (await apiProjectsService.get(P))?.reference, 'P-2026-001')
  eq('fiche : adresse', last().url, `http://api.test/api/v1/projects/${P}`)
  handler = () => ({ status: 404, body: { message: 'No query results for model [App\\Models\\Project] x' } })
  eq('fiche introuvable ou hors de portée : null', await apiProjectsService.get('x'), null)
  handler = () => ({ status: 500, body: { message: 'SQLSTATE[HY000]' } })
  await refused('fiche : erreur serveur sans détail technique', () => apiProjectsService.get(P), 500, 'Erreur du serveur. Réessayez plus tard.')
  handler = () => ({ status: 403, body: { message: 'This action is unauthorized.' } })
  await refused('fiche : 403 reste une erreur (pas null)', () => apiProjectsService.get(P), 403, 'Accès refusé : votre profil n’a pas le droit d’effectuer cette action.')

  // --- projets : écriture ---
  const input = { name: 'Maison', type: 'construction_neuve' as const, clientId: 'c-1', siteAddress: 'Antsirabe', surfaceM2: 120, levels: 2 }
  handler = () => ({ status: 201, body: { data: project } })
  await apiProjectsService.create(input)
  eq('création : POST et corps', [last().method, last().url, last().body], ['POST', 'http://api.test/api/v1/projects', input])
  handler = () => ({ status: 200, body: { data: project } })
  await apiProjectsService.update(P, input)
  eq('modification : PUT', [last().method, last().url], ['PUT', `http://api.test/api/v1/projects/${P}`])
  eq('modification : un champ vidé n’est pas envoyé (le serveur le met à vide)', 'description' in (last().body as object), false)
  eq('statut : PATCH', (await apiProjectsService.setStatus(P, 'en_cours')).status, 'en_cours')
  eq('statut : adresse et corps', [last().method, last().url, last().body], ['PATCH', `http://api.test/api/v1/projects/${P}/status`, { status: 'en_cours' }])
  handler = () => ({ status: 403, body: { message: 'Accès refusé : votre profil n’a pas le droit d’effectuer cette action.' } })
  await refused('statut : profil sans droit', () => apiProjectsService.setStatus(P, 'valide'), 403, 'Accès refusé : votre profil n’a pas le droit d’effectuer cette action.')
  handler = () => ({ status: 422, body: { message: 'x', errors: { clientId: ['Ce client est archivé : choisissez un client actif.'] } } })
  await refused('création : validation 422, premier message', () => apiProjectsService.create(input), 422, 'Ce client est archivé : choisissez un client actif.')

  // --- structure ---
  const level = { id: 'l-1', projectId: P, name: 'Rez-de-chaussée', order: 1 }
  const room = { id: 'r-1', projectId: P, levelId: 'l-1', name: 'Séjour', length: 6.4, width: 4.8, height: 2.8, openings: [], source: 'plan', status: 'brouillon', recordedBy: 'Njaka', recordedAt: '2026-11-27' }
  handler = () => ({ status: 200, body: { data: { levels: [level], rooms: [room] } } })
  const loaded = await apiStructureService.load(P)
  eq('structure : niveaux et pièces', [loaded.levels.length, loaded.rooms.length, last().url], [1, 1, `http://api.test/api/v1/projects/${P}/structure`])

  handler = () => ({ status: 201, body: { data: level } })
  await apiStructureService.createLevel(P, '  Étage 1 ')
  eq('niveau : création', [last().method, last().url, last().body], ['POST', `http://api.test/api/v1/projects/${P}/levels`, { name: 'Étage 1' }])
  handler = () => ({ status: 200, body: { data: level } })
  await apiStructureService.updateLevel('l-1', ' Sous-sol ')
  eq('niveau : renommage', [last().method, last().url, last().body], ['PUT', 'http://api.test/api/v1/levels/l-1', { name: 'Sous-sol' }])
  handler = () => ({ status: 204 })
  eq('niveau : suppression sans contenu', await apiStructureService.deleteLevel('l-1'), undefined)
  eq('niveau : DELETE', [last().method, last().url], ['DELETE', 'http://api.test/api/v1/levels/l-1'])
  handler = () => ({ status: 422, body: { message: 'Ce niveau contient encore des pièces. Déplacez-les ou supprimez-les d’abord.', errors: { level: ['Ce niveau contient encore des pièces. Déplacez-les ou supprimez-les d’abord.'] } } })
  await refused('niveau : refus s’il contient des pièces', () => apiStructureService.deleteLevel('l-1'), 422, 'Ce niveau contient encore des pièces. Déplacez-les ou supprimez-les d’abord.')

  const roomInput: RoomInput = {
    projectId: P, levelId: 'l-1', name: 'Cuisine', length: 3.5, width: 3.2, height: 2.8,
    openings: [{ id: 'o-1', label: 'Fenêtre', width: 1.2, height: 1.2, quantity: 2 }],
    source: 'releve_chantier', status: 'brouillon',
  }
  handler = () => ({ status: 201, body: { data: room } })
  await apiStructureService.createRoom(roomInput)
  eq('pièce : création, projet dans l’adresse', [last().method, last().url], ['POST', `http://api.test/api/v1/projects/${P}/rooms`])
  eq('pièce : le projet n’est pas dans le corps', 'projectId' in (last().body as object), false)
  eq('pièce : corps envoyé', last().body, { name: 'Cuisine', levelId: 'l-1', length: 3.5, width: 3.2, height: 2.8, openings: roomInput.openings, source: 'releve_chantier', sourceNote: null, status: 'brouillon' })
  handler = () => ({ status: 200, body: { data: room } })
  await apiStructureService.updateRoom('r-1', { ...roomInput, sourceNote: 'Plan, indice B' })
  eq('pièce : modification', [last().method, last().url, (last().body as any).sourceNote], ['PUT', 'http://api.test/api/v1/rooms/r-1', 'Plan, indice B'])
  handler = () => ({ status: 204 })
  await apiStructureService.deleteRoom('r-1')
  eq('pièce : suppression', [last().method, last().url], ['DELETE', 'http://api.test/api/v1/rooms/r-1'])

  handler = () => ({ status: 403, body: { message: 'Cette mesure est validée : seule une personne autorisée peut la modifier ou la supprimer.' } })
  await refused('mesure validée verrouillée : message du serveur', () => apiStructureService.updateRoom('r-1', roomInput), 403, 'Cette mesure est validée : seule une personne autorisée peut la modifier ou la supprimer.')
  handler = () => ({ status: 403, body: { message: 'Seules les personnes autorisées peuvent valider ou rejeter une mesure.' } })
  await refused('validation réservée : message du serveur', () => apiStructureService.createRoom({ ...roomInput, status: 'validee' }), 403, 'Seules les personnes autorisées peuvent valider ou rejeter une mesure.')
  handler = () => ({ status: 422, body: { message: 'x', errors: { openings: ['Les ouvertures dépassent la surface des murs'] } } })
  await refused('pièce : ouvertures trop grandes', () => apiStructureService.createRoom(roomInput), 422, 'Les ouvertures dépassent la surface des murs')
  handler = () => 'network'
  await refused('serveur injoignable', () => apiStructureService.load(P), 0, 'Impossible de joindre le serveur. Vérifiez votre connexion et réessayez.')

  console.log(fails === 0 ? '\nTOUT EST OK' : `\n${fails} ÉCHEC(S)`)
  process.exit(fails === 0 ? 0 : 1)
}
main()