// Vérifie la disposition à couloir central : accès par le couloir, fenêtres, surfaces gardées, emprise, diagnostics.
import { computeMetrics, validatePlan } from '../src/lib/plan'
import { generatePlanCandidates, roomKindOf, type PlanCandidate } from '../src/lib/planGenerator'
import { rectOfRoom } from '../src/lib/planFurniture'

let fails = 0
function eq(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got), w = JSON.stringify(want)
  if (g === w) console.log(`OK   ${name}`)
  else { fails++; console.log(`FAIL ${name}\n     obtenu ${g}\n     attendu ${w}`) }
}
const ok = (name: string, c: boolean) => eq(name, c, true)

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const mk = (list: Array<[string, number, number]>) => list.map(([name, length, width], i) => ({ id: U(i + 1), name, length, width, height: 2.8 }))
const program = mk([['Entrée', 2, 1.8], ['Séjour/Salon', 6, 4.5], ['Cuisine', 4, 3.5], ['Buanderie', 2.5, 2], ['Chambre parentale', 4.5, 3.8], ['Chambre 2', 3.5, 3.2], ['Chambre 3', 3.5, 3.2], ['Salle de bain', 3, 2.2], ['WC', 1.5, 1.2]])
const netArea = program.reduce((s, r) => s + r.length * r.width, 0)

const res = generatePlanCandidates(program)
const spine = res.candidates.filter((c) => c.mode === 'couloir')
ok('des variantes à couloir central sont proposées', spine.length >= 3)
ok('elles sont valides', spine.every((c) => c.valid))
ok('elles passent devant les autres (meilleure note)', res.candidates[0].mode === 'couloir' && res.candidates[0].score >= 80)

type Doc = PlanCandidate['doc']
/** Centre d'une ouverture, dans le repère du plan. */
function centerOf(doc: Doc, o: Doc['openings'][number]): [number, number] {
  const w = doc.walls.find((x) => x.id === o.wallId)!
  const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1])
  const t = o.offset + o.width / 2
  return [w.a[0] + ((w.b[0] - w.a[0]) / len) * t, w.a[1] + ((w.b[1] - w.a[1]) / len) * t]
}
/** La pièce est-elle contre le mur de cette ouverture (face à 100 mm de l'axe du mur, ouverture dans l'étendue de la face) ? */
function touches(doc: Doc, o: Doc['openings'][number], room: Doc['rooms'][number]): boolean {
  const w = doc.walls.find((x) => x.id === o.wallId)!
  const q = rectOfRoom(room)!
  const [cx, cy] = centerOf(doc, o)
  const horizontal = Math.abs(w.a[1] - w.b[1]) < 1
  return horizontal
    ? (Math.abs(w.a[1] - (q.y - 100)) < 2 || Math.abs(w.a[1] - (q.y + q.h + 100)) < 2) && cx >= q.x && cx <= q.x + q.w
    : (Math.abs(w.a[0] - (q.x - 100)) < 2 || Math.abs(w.a[0] - (q.x + q.w + 100)) < 2) && cy >= q.y && cy <= q.y + q.h
}
/** Noms des pièces reliées au couloir par une porte ou un passage. */
function linkedToCorridor(c: PlanCandidate): Set<string> {
  const doc = c.doc
  const corridor = doc.rooms.find((r) => roomKindOf(r.name) === 'corridor')!
  const linked = new Set<string>()
  for (const o of doc.openings.filter((x) => x.kind !== 'window')) {
    if (!touches(doc, o, corridor)) continue
    for (const r of doc.rooms) if (r.id !== corridor.id && touches(doc, o, r)) linked.add(r.name)
  }
  return linked
}
const hasWindow = (doc: Doc, name: string): boolean => {
  const room = doc.rooms.find((r) => r.name === name)!
  return doc.openings.some((o) => o.kind === 'window' && touches(doc, o, room))
}

for (const c of spine) {
  const tag = `${c.label} (${(c.outer.width / 1000).toFixed(1)} × ${(c.outer.depth / 1000).toFixed(1)} m)`
  eq(`${tag} : plan valide`, validatePlan(c.doc), [])
  const corridor = c.doc.rooms.find((r) => roomKindOf(r.name) === 'corridor')!
  const cr = rectOfRoom(corridor)!
  ok(`${tag} : un couloir de 1,10 m au moins, calculé`, Math.min(cr.w, cr.h) >= 1100 && Math.max(cr.w, cr.h) >= 6000)
  const linked = linkedToCorridor(c)
  for (const name of ['Chambre parentale', 'Chambre 2', 'Chambre 3', 'Salle de bain', 'WC']) ok(`${tag} : ${name} s'ouvre sur le couloir`, linked.has(name))
  ok(`${tag} : couloir relié au séjour`, linked.has('Séjour/Salon'))
  ok(`${tag} : aucune alerte de passage par une chambre`, c.issues.every((i) => i.code !== 'PRIVACY_PATH'))
  ok(`${tag} : aucune alerte bloquante ni à vérifier`, c.issues.every((i) => i.severity === 'info'))
  ok(`${tag} : fenêtre dans chaque chambre, le séjour et la cuisine`, ['Chambre parentale', 'Chambre 2', 'Chambre 3', 'Séjour/Salon', 'Cuisine'].every((n) => hasWindow(c.doc, n)))
  // Surfaces saisies conservées (à l'arrondi près), sauf le couloir qui est calculé
  const metrics = computeMetrics(c.doc)
  let areasKept = true
  for (const src of program) {
    const r = c.doc.rooms.find((x) => x.roomId === src.id)!
    const got = metrics.rooms.find((m) => m.id === r.id)!.areaM2
    if (Math.abs(got - src.length * src.width) > 0.08 * src.length * src.width && !(src.name === 'WC')) areasKept = false
  }
  ok(`${tag} : surfaces saisies conservées (±8 %)`, areasKept)
  const wc = c.doc.rooms.find((r) => r.name === 'WC')!, wcr = rectOfRoom(wc)!
  ok(`${tag} : le WC garde ses dimensions (1,5 × 1,2)`, [Math.max(wcr.w, wcr.h), Math.min(wcr.w, wcr.h)].join() === '1500,1200')
  ok(`${tag} : dimensions ajustées signalées`, c.issues.some((i) => i.code === 'DIMENSIONS_ADJUSTED'))
  ok(`${tag} : surface nette = pièces + couloir`, Math.abs(metrics.totals.areaM2 - (netArea + (cr.w * cr.h) / 1e6)) < 0.5)
}

// Dimensions strictes : jamais de couloir central (il ajuste les côtés)
ok('dimensions strictes : aucune variante à couloir', generatePlanCandidates(program, { keepDimensions: true }).candidates.every((c) => c.mode === 'exact'))

// Emprise : ce qui tient est proposé, ce qui ne tient pas est expliqué avec le manque chiffré
const roomy = generatePlanCandidates(program, { envelope: { width: 13000, depth: 10500 } })
ok('emprise 13 × 10,5 m : variantes valides à couloir', roomy.candidates.some((c) => c.valid && c.mode === 'couloir' && c.outer.width <= 13000 && c.outer.depth <= 10500 || c.valid && c.mode === 'couloir' && c.outer.width <= 10500 && c.outer.depth <= 13000))
eq('emprise suffisante : aucun diagnostic', roomy.diagnostics, [])
const tight = generatePlanCandidates(program, { envelope: { width: 12000, depth: 9600 } })
ok('emprise 12 × 9,6 m : aucune variante valide (pas de fausse réussite)', tight.candidates.every((c) => !c.valid))
ok('emprise 12 × 9,6 m : diagnostic chiffré', tight.diagnostics.length >= 1 && /115,2/.test(tight.diagnostics[0]) && /de plus/.test(tight.diagnostics[0]) && /97,5/.test(tight.diagnostics[0]))

// Couloir saisi par l'utilisateur : il est réutilisé (même id), sa longueur est calculée
const withCorridor = mk([['Entrée', 2, 1.8], ['Séjour/Salon', 6, 4.5], ['Cuisine', 4, 3.5], ['Chambre 1', 3.5, 3.2], ['Chambre 2', 3.5, 3.2], ['Salle de bain', 3, 2.2], ['Couloir', 4, 1.1]])
const wc = generatePlanCandidates(withCorridor).candidates.find((c) => c.mode === 'couloir' && c.valid)
ok('couloir saisi : variante valide', wc !== undefined)
ok('couloir saisi : relié au projet par son identifiant', wc?.doc.rooms.find((r) => r.name === 'Couloir')?.roomId === U(7))
ok('couloir saisi : sa longueur est calculée et signalée', (() => { const q = rectOfRoom(wc!.doc.rooms.find((r) => r.name === 'Couloir')!)!; return Math.max(q.w, q.h) > 4000 })() && wc!.issues.some((i) => i.code === 'DIMENSIONS_ADJUSTED' && /Couloir/.test(i.message)))

// Programmes sans bande de nuit ou sans pièce de vie : pas de couloir inventé
const onlyDay = generatePlanCandidates(mk([['Séjour', 5, 4], ['Cuisine', 3.5, 3], ['Bureau', 3, 3]]))
ok('programme sans chambre : pas de couloir central', onlyDay.candidates.every((c) => c.mode !== 'couloir'))
eq('déterministe', generatePlanCandidates(program).candidates.map((c) => [c.label, c.score, JSON.stringify(c.doc)]), res.candidates.map((c) => [c.label, c.score, JSON.stringify(c.doc)]))

// --- Lumière réelle : une fenêtre (ou la porte d'entrée) donne sur l'extérieur, jamais sur une fente entre deux pièces ni sur un double mur
function opensOutside(c: PlanCandidate, o: PlanCandidate['doc']['openings'][number]): boolean {
  const doc = c.doc
  const w = doc.walls.find((x) => x.id === o.wallId)!
  const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1])
  const cx = w.a[0] + ((w.b[0] - w.a[0]) / len) * (o.offset + o.width / 2)
  const cy = w.a[1] + ((w.b[1] - w.a[1]) / len) * (o.offset + o.width / 2)
  const nx = (w.b[1] - w.a[1]) / len, ny = -(w.b[0] - w.a[0]) / len
  const free = (px: number, py: number) =>
    !doc.rooms.some((r) => { if (/terrasse|balcon/i.test(r.name)) return false; const q = rectOfRoom(r)!; return px >= q.x && px <= q.x + q.w && py >= q.y && py <= q.y + q.h })
    && !doc.walls.some((x) => { const h = x.thickness / 2; return px >= Math.min(x.a[0], x.b[0]) - h && px <= Math.max(x.a[0], x.b[0]) + h && py >= Math.min(x.a[1], x.b[1]) - h && py <= Math.max(x.a[1], x.b[1]) + h })
  const d = w.thickness / 2 + 300
  return free(cx + nx * d, cy + ny * d) || free(cx - nx * d, cy - ny * d)
}
const floor1 = mk([['Palier', 3, 2], ['Salon étage', 5, 4], ['Chambre parentale', 4.5, 3.8], ['Chambre 4', 3.5, 3.2], ['Chambre 5', 3.5, 3.2], ['Chambre 6', 3.5, 3.2], ['Salle de bain', 3, 2.2], ['WC', 1.5, 1.2], ['Terrasse', 4, 2.5]])
const all = [
  ...generatePlanCandidates(program, { keepDimensions: true }).candidates,
  ...generatePlanCandidates(program).candidates,
  ...generatePlanCandidates(floor1, { keepDimensions: true }).candidates,
  ...generatePlanCandidates(floor1).candidates,
].filter((c) => c.valid)
ok(`${all.length} variantes valides testées pour la lumière réelle`, all.length >= 8)
ok('toutes les fenêtres et portes d’entrée donnent sur l’extérieur', all.every((c) => c.doc.openings.filter((o) => o.kind === 'window' || o.label === 'Porte d’entrée').every((o) => opensOutside(c, o))))

// --- 1er étage : programme chambres + salon + palier + terrasse
const upper = generatePlanCandidates(floor1)
const upperSpine = upper.candidates.filter((c) => c.mode === 'couloir' && c.valid)
ok('1er étage : des variantes à couloir valides', upperSpine.length >= 3)
ok('1er étage : bonne note (≥ 85)', upperSpine[0].score >= 85)
ok('1er étage : le palier sert de couloir, relié par son identifiant', upperSpine[0].doc.rooms.find((r) => r.name === 'Palier')?.roomId === U(1))
ok('1er étage : chaque chambre s’ouvre sur le palier', (() => { const l = linkedToCorridor(upperSpine[0]); return ['Chambre parentale', 'Chambre 4', 'Chambre 5', 'Chambre 6', 'Salle de bain'].every((n) => l.has(n)) })())
ok('1er étage : le WC s’ouvre sur le palier, pas sur le salon', upperSpine.every((c) => linkedToCorridor(c).has('WC')))
ok('1er étage : sans alerte bloquante', upperSpine.every((c) => c.issues.every((i) => i.severity !== 'blocking')))
ok('1er étage : ouvrir une porte dans la pièce voisine n’est plus signalé comme collision', upperSpine.every((c) => c.issues.every((i) => i.code !== 'OPENING_COLLISION')))

console.log(fails === 0 ? '\nTOUT EST OK' : `\n${fails} ÉCHEC(S)`)
process.exit(fails === 0 ? 0 : 1)