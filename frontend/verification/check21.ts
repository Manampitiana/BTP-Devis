// Vérifie le générateur de variantes de plan (lib/planGenerator.ts) : contraintes dures, ouvertures, score explicable, déterminisme.
import { computeMetrics, validatePlan, wallLength, type PlanDocument } from '../src/lib/plan'
import { DEFAULT_PROFILE, generatePlanCandidates, PLAN_ENGINE_VERSION, roomKindOf, type PlanCandidate } from '../src/lib/planGenerator'

let fails = 0
function eq(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got)
  const w = JSON.stringify(want)
  if (g === w) console.log(`OK   ${name}`)
  else { fails++; console.log(`FAIL ${name}\n     obtenu ${g}\n     attendu ${w}`) }
}
const ok = (name: string, cond: boolean) => eq(name, cond, true)

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const room = (n: number, name: string, length: number, width: number) => ({ id: U(n), name, length, width, height: 2.8 })
const house = [
  room(1, 'Séjour', 5.5, 4), room(2, 'Cuisine', 3.5, 3), room(3, 'Chambre 1', 3.5, 3.2), room(4, 'Chambre 2', 3.2, 3),
  room(5, 'Salle de bain', 2.4, 2), room(6, 'WC', 1.2, 1), room(7, 'Couloir', 3, 1.1),
]

// --- Types de pièces déduits du nom
eq('types de pièces', ['Séjour', 'Salle à manger', 'Cuisine', 'Chambre parentale', 'Salle d’eau', 'WC', 'Couloir', 'Garage', 'Buanderie', 'Local technique'].map(roomKindOf),
  ['living', 'living', 'kitchen', 'bedroom', 'bath', 'wc', 'corridor', 'garage', 'laundry', 'other'])

// --- Maison courante
const res = generatePlanCandidates(house)
const valid = res.candidates.filter((c) => c.valid)
ok('plusieurs variantes valides', valid.length >= 2)
ok('les valides précèdent les rejetées', res.candidates.every((c, i, a) => i === 0 || a[i - 1].valid || !c.valid))
ok('classées de la meilleure à la moins bonne', valid.every((c, i) => i === 0 || valid[i - 1].score >= c.score))
ok('libellés A, B, C…', res.candidates.every((c, i) => c.label === `Variante ${String.fromCharCode(65 + i)}`))
eq('version du moteur', res.engine, PLAN_ENGINE_VERSION)
ok('hypothèses affichées', res.hypotheses.length >= 4 && res.hypotheses.some((h) => /nord/i.test(h)))

for (const c of valid) {
  const doc: PlanDocument = c.doc
  const tag = `${c.label} (${c.mode})`
  eq(`${tag} : plan valide pour lib/plan.ts`, validatePlan(doc), [])
  ok(`${tag} : note entre 1 et 100`, c.score >= 1 && c.score <= 100)
  eq(`${tag} : poids des critères = 100`, c.criteria.reduce((s, k) => s + k.weight, 0), 100)
  ok(`${tag} : note = somme des points arrondie`, Math.abs(Math.round(c.criteria.reduce((s, k) => s + k.points, 0)) - c.score) <= 1)
  ok(`${tag} : chaque critère a une explication`, c.criteria.every((k) => k.note.length > 10))
  ok(`${tag} : aucune alerte bloquante`, c.issues.every((i) => i.severity !== 'blocking'))
  ok(`${tag} : avis structure signalé`, c.issues.some((i) => i.code === 'STRUCTURE_REVIEW'))
  const doors = doc.openings.filter((o) => o.kind === 'door')
  ok(`${tag} : une porte d'entrée sur un mur extérieur`, doors.some((o) => doc.walls.find((w) => w.id === o.wallId)?.kind === 'exterior'))
  ok(`${tag} : fenêtres seulement sur des murs extérieurs`, doc.openings.filter((o) => o.kind === 'window').every((o) => doc.walls.find((w) => w.id === o.wallId)?.kind === 'exterior'))
  ok(`${tag} : portes intérieures seulement sur des murs intérieurs`, doors.filter((o) => doc.walls.find((w) => w.id === o.wallId)?.kind === 'interior').length === doors.length - 1)
  ok(`${tag} : pas d'ouverture à moins de 50 mm d'un angle`, doc.openings.every((o) => { const len = wallLength(doc.walls.find((w) => w.id === o.wallId)!); return o.offset >= 50 && o.offset + o.width <= len - 50 }))
  // Accessibilité : n pièces = n-1 portes/passages intérieurs au moins (arbre d'accès) + 1 entrée
  ok(`${tag} : chaque pièce est desservie (portes ≥ pièces)`, doc.openings.filter((o) => o.kind === 'door').length >= doc.rooms.length)
  ok(`${tag} : le métré se calcule`, computeMetrics(doc).totals.areaM2 > 0)
  ok(`${tag} : pièces liées au projet`, doc.rooms.every((r) => r.roomId !== undefined))
}

// --- Déterminisme : mêmes entrées + même moteur = mêmes variantes
const again = generatePlanCandidates(house)
eq('déterministe', again.candidates.map((c) => [c.label, c.score, JSON.stringify(c.doc)]), res.candidates.map((c) => [c.label, c.score, JSON.stringify(c.doc)]))

// --- Emprise trop petite : aucune fausse réussite, la raison est donnée
const tight = generatePlanCandidates(house, { envelope: { width: 6000, depth: 6000 } })
ok('emprise trop petite : aucune variante valide', tight.candidates.length > 0 && tight.candidates.every((c) => !c.valid && c.score === 0))
ok('emprise trop petite : ROOM_OUTSIDE_ENVELOPE', tight.candidates.every((c) => c.issues.some((i) => i.code === 'ROOM_OUTSIDE_ENVELOPE' && i.severity === 'blocking')))
// Emprise confortable : les variantes qui tiennent respectent l'emprise (dans l'une ou l'autre orientation de la parcelle)
const roomy = generatePlanCandidates(house, { envelope: { width: 13000, depth: 10000 } })
ok('emprise confortable : des variantes valides', roomy.candidates.some((c) => c.valid))
ok('emprise confortable : les valides tiennent dedans', roomy.candidates.filter((c) => c.valid).every((c) => c.outer.width <= 13000 && c.outer.depth <= 10000))

// --- Entrée imposée : la porte d'entrée est sur la façade demandée
for (const side of ['N', 'E', 'S', 'W'] as const) {
  const r = generatePlanCandidates(house, { entrySide: side })
  const c = r.candidates.find((x) => x.valid)
  if (!c) { ok(`entrée ${side} : au moins une variante valide`, false); continue }
  const entry = c.doc.openings.find((o) => o.label === 'Porte d’entrée')!
  const w = c.doc.walls.find((x) => x.id === entry.wallId)!
  const xs = c.doc.walls.flatMap((x) => [x.a[0], x.b[0]])
  const ys = c.doc.walls.flatMap((x) => [x.a[1], x.b[1]])
  const onSide = side === 'N' ? w.a[1] === w.b[1] && w.a[1] === Math.min(...ys) : side === 'S' ? w.a[1] === w.b[1] && w.a[1] === Math.max(...ys) : side === 'W' ? w.a[0] === w.b[0] && w.a[0] === Math.min(...xs) : w.a[0] === w.b[0] && w.a[0] === Math.max(...xs)
  ok(`entrée imposée ${side} : porte d'entrée sur cette façade`, onSide)
}

// --- Programme trop grand pour la façade : fenêtre impossible = alerte, pas de fenêtre dessinée au hasard
const many = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => room(n, `Chambre ${n}`, 3.2, 3.2))
const crowded = generatePlanCandidates(many)
ok('9 chambres : au moins une pièce sans façade → WINDOW_MISSING (bloquant) et variante rejetée',
  crowded.candidates.some((c) => !c.valid && c.issues.some((i) => i.code === 'WINDOW_MISSING' && i.severity === 'blocking')))
ok('9 chambres : jamais de fenêtre sur un mur intérieur', crowded.candidates.every((c) => c.doc.openings.filter((o) => o.kind === 'window').every((o) => c.doc.walls.find((w) => w.id === o.wallId)?.kind === 'exterior')))

// --- Cas limites
eq('aucune pièce : aucune variante', generatePlanCandidates([]).candidates, [])
const bad = generatePlanCandidates([room(1, 'Séjour', 5, 4), { ...room(2, 'Cave', 0, 3), length: 0 }])
eq('pièce sans dimensions écartée et signalée', bad.skipped, ['Cave'])
const single = generatePlanCandidates([room(1, 'Studio', 5, 4)])
ok('une seule pièce : variante valide avec porte d’entrée et fenêtre', single.candidates[0]?.valid === true && single.candidates[0].doc.openings.some((o) => o.kind === 'door') && single.candidates[0].doc.openings.some((o) => o.kind === 'window'))
const two = generatePlanCandidates([room(1, 'Séjour', 5, 4), room(2, 'Chambre', 3.5, 3.2)])
ok('deux pièces : reliées par une porte', two.candidates.some((c) => c.valid && c.doc.openings.filter((o) => o.kind === 'door').length === 2))

// --- Profil de règles configurable : un seuil plus sévère change le résultat, sans toucher au moteur
const strict = generatePlanCandidates(house, { profile: { ...DEFAULT_PROFILE, minSide: { ...DEFAULT_PROFILE.minSide, bedroom: 4000 } } })
ok('profil plus sévère : alertes ROOM_TOO_SMALL sur les chambres', strict.candidates.some((c) => c.issues.some((i) => i.code === 'ROOM_TOO_SMALL' && /Chambre/.test(i.message))))

// --- Aucune variante ne modifie les pièces d'entrée (les sources restent intactes)
eq('sources non modifiées', house[0], room(1, 'Séjour', 5.5, 4))

// --- Aucune variante n'a de NaN ni d'ouverture avec coordonnée non entière
const all: PlanCandidate[] = [...res.candidates, ...crowded.candidates]
ok('ouvertures et murs en millimètres entiers', all.every((c) => c.doc.openings.every((o) => [o.offset, o.width, o.height, o.sill].every(Number.isInteger)) && c.doc.walls.every((w) => [...w.a, ...w.b, w.thickness].every(Number.isInteger))))
ok('scores finis', all.every((c) => Number.isFinite(c.score) && c.criteria.every((k) => Number.isFinite(k.points))))

console.log(fails === 0 ? '\nTOUT EST OK' : `\n${fails} ÉCHEC(S)`)
process.exit(fails === 0 ? 0 : 1)