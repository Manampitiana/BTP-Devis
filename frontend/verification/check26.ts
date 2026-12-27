// Vérifie l'envoi des quantités du plan vers le métré : idempotent, validé avant écriture, en brouillon.
import { planTakeoff } from '../src/lib/planQuantities'
import { metreInputFor, planTag, sendQuantitiesToMetre } from '../src/lib/planMetreSync'
import { generatePlanCandidates } from '../src/lib/planGenerator'
import type { MetreLine, MetreLineInput, MetreService } from '../src/types/metre'
import type { WorkItem } from '../src/types/works'

let fails = 0
function eq(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got), w = JSON.stringify(want)
  if (g === w) console.log(`OK   ${name}`)
  else { fails++; console.log(`FAIL ${name}\n     obtenu ${g}\n     attendu ${w}`) }
}
const ok = (name: string, c: boolean) => eq(name, c, true)

/** Service de métré en mémoire, identique au contrat réel. */
function memoryService(): MetreService & { rows: MetreLine[] } {
  const rows: MetreLine[] = []
  let n = 0
  return {
    rows,
    async list(projectId) { return rows.filter((r) => r.projectId === projectId) },
    async create(input: MetreLineInput) { const l: MetreLine = { ...input, id: `m${++n}`, recordedBy: 'u', recordedAt: 'd' }; rows.push(l); return l },
    async update(id, input) { const i = rows.findIndex((r) => r.id === id); rows[i] = { ...rows[i], ...input }; return rows[i] },
    async remove(id) { rows.splice(rows.findIndex((r) => r.id === id), 1) },
  }
}
const work = (id: string, unit: WorkItem['unit'], structural = false): WorkItem => ({ id, code: id.toUpperCase(), name: `Ouvrage ${id}`, categoryId: 'c', unit, measureMethod: '', structural, components: [], recipeStatus: 'validee' } as WorkItem)

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const prog = ['Séjour', 'Cuisine', 'Chambre 1', 'Chambre 2', 'Salle de bain'].map((name, i) => ({ id: U(i + 1), name, length: [5, 3.5, 3.5, 3.2, 2.4][i], width: [4, 3, 3.2, 3, 2][i], height: 2.8 }))
const doc = generatePlanCandidates(prog).candidates.find((c) => c.valid)!.doc
const takeoff = planTakeoff(doc)
const ctx = { projectId: 'p1', levelId: 'n1', levelName: 'Rez-de-chaussée', revision: 4 }
const byKey = (k: string) => takeoff.lines.find((l) => l.key === k)!
const pick = new Map([['carrelage', work('carrelage', 'm2')], ['enduit', work('enduit', 'm2')], ['beton', work('beton', 'm3', true)]])
const mapping: Record<string, string> = { sol_interieur: 'carrelage', enduit_interieur: 'enduit', maconnerie_ext_m3: 'beton' }
const lines = takeoff.lines.filter((l) => mapping[l.key])
const workFor = (l: { key: string }) => pick.get(mapping[l.key])

ok('trois quantités à envoyer', lines.length === 3)

// --- Premier envoi : 3 lignes créées
const svc = memoryService()
const r1 = await sendQuantitiesToMetre(svc, lines, workFor, ctx)
eq('premier envoi : 3 créées, 0 mise à jour', [r1.created, r1.updated], [3, 0])
eq('la quantité envoyée est celle du plan', svc.rows.find((r) => r.workItemId === 'carrelage')!.inputs.value, byKey('sol_interieur').quantity)
ok('saisie manuelle en brouillon (à contrôler)', svc.rows.every((r) => r.method === 'manual' && r.status !== 'validee' && r.result.manual))
ok('la note porte la marque du niveau, la clé, la révision et le nom du niveau', svc.rows.every((r) => /^\[plan:n1:[a-z_0-9:x]+\]/.test(r.note!) && r.note!.includes('révision 4') && r.note!.includes('Rez-de-chaussée')))
eq('ouvrage structurel : à vérifier obligatoirement', svc.rows.find((r) => r.workItemId === 'beton')!.status, 'a_verifier')

// --- Deuxième envoi (plan modifié, nouvelle révision) : mises à jour, jamais de doublon
const r2 = await sendQuantitiesToMetre(svc, lines.map((l) => ({ ...l, quantity: l.quantity + 1 })), workFor, { ...ctx, revision: 5 })
eq('deuxième envoi : 0 créée, 3 mises à jour', [r2.created, r2.updated], [0, 3])
eq('toujours 3 lignes dans le métré', svc.rows.length, 3)
ok('quantité et révision mises à jour', svc.rows.find((r) => r.workItemId === 'carrelage')!.inputs.value === byKey('sol_interieur').quantity + 1 && svc.rows.every((r) => r.note!.includes('révision 5')))

// --- Changer d'ouvrage met à jour la même ligne (pas de doublon)
const r3 = await sendQuantitiesToMetre(svc, [byKey('sol_interieur')], () => work('autre', 'm2'), ctx)
eq('changement d’ouvrage : mise à jour', [r3.created, r3.updated, svc.rows.length, svc.rows.some((r) => r.workItemId === 'autre')], [0, 1, 3, true])

// --- Un autre niveau ou un autre projet ne touche pas ces lignes
const other = await sendQuantitiesToMetre(svc, [byKey('sol_interieur')], () => work('carrelage', 'm2'), { ...ctx, levelId: 'n2', levelName: '1er étage' })
eq('autre niveau : nouvelle ligne', [other.created, svc.rows.length], [1, 4])
const otherProject = await sendQuantitiesToMetre(svc, [byKey('sol_interieur')], () => work('carrelage', 'm2'), { ...ctx, projectId: 'p2' })
eq('autre projet : nouvelle ligne', [otherProject.created, svc.rows.length], [1, 5])

// --- Validation avant écriture : une erreur d'unité n'écrit rien
const svc2 = memoryService()
let threw = ''
try { await sendQuantitiesToMetre(svc2, lines, (l) => (l.key === 'maconnerie_ext_m3' ? work('mauvais', 'm2') : workFor(l)), ctx) } catch (e) { threw = (e as Error).message }
ok('unité incompatible : erreur claire', /m3/.test(threw) && /Ouvrage mauvais/.test(threw))
eq('unité incompatible : aucune ligne écrite', svc2.rows.length, 0)

// --- Lignes sans ouvrage choisi : ignorées
const svc3 = memoryService()
const r4 = await sendQuantitiesToMetre(svc3, takeoff.lines, workFor, ctx)
eq('seules les lignes avec ouvrage sont envoyées', [r4.created, svc3.rows.length], [3, 3])
eq('marque', planTag('n1', 'sol_interieur'), '[plan:n1:sol_interieur]')
eq('metreInputFor : projet et ouvrage', (({ projectId, workItemId }) => [projectId, workItemId])(metreInputFor(byKey('plafond'), work('p', 'm2'), ctx)), ['p1', 'p'])

console.log(fails === 0 ? '\nTOUT EST OK' : `\n${fails} ÉCHEC(S)`)
process.exit(fails === 0 ? 0 : 1)