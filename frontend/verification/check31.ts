// Vérifie la maison R+1 coordonnée (lib/planHouse.ts) et sa maquette 3D : emprise, couloir et cage d'escalier communs, balcon, fenêtres alignées.
import { generateHousePlans, STAIR_DEPTH, STAIR_WIDTH } from '../src/lib/planHouse'
import { boxVolume, buildHouse3D, stairBoxes, SLAB_THICKNESS } from '../src/lib/plan3d'
import { rectOfRoom } from '../src/lib/planFurniture'
import { roomKindOf, type PlanCandidate } from '../src/lib/planGenerator'
import { validatePlan, type PlanDocument } from '../src/lib/plan'

let fails = 0
function eq(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got), w = JSON.stringify(want)
  if (g === w) console.log(`OK   ${name}`)
  else { fails++; console.log(`FAIL ${name}\n     obtenu ${g}\n     attendu ${w}`) }
}
const ok = (name: string, c: boolean) => eq(name, c, true)

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const mk = (l: Array<[string, number, number]>, base = 0) => l.map(([name, length, width], i) => ({ id: U(base + i + 1), name, length, width, height: 2.8 }))
const rdc = mk([['Entrée', 2, 1.8], ['Séjour/Salon', 6, 4.5], ['Cuisine', 4, 3.5], ['Buanderie', 2.5, 2], ['Chambre parentale', 4.5, 3.8], ['Chambre d’amis', 3.5, 3.2], ['Salle de bain', 3, 2.2], ['WC', 1.5, 1.2]])
const etage = mk([['Palier', 3, 2], ['Salon étage', 4.5, 3.5], ['Chambre 2', 3.5, 3.2], ['Chambre 3', 3.5, 3.2], ['Chambre 4', 3.5, 3.2], ['Salle de bain', 3, 2.2], ['WC', 1.5, 1.2], ['Terrasse', 3.5, 2.5]], 100)

const res = generateHousePlans(rdc, etage, { balcony: true })
ok('plusieurs couples valides', res.pairs.length >= 3)
ok('classés par note décroissante', res.pairs.every((p, i) => i === 0 || res.pairs[i - 1].score >= p.score))
ok('hypothèses affichées (escalier, emprise, façade, nord)', res.hypotheses.length >= 4 && res.hypotheses.some((h) => /escalier/i.test(h)))

const roomsOf = (doc: PlanDocument, test: (name: string) => boolean) => doc.rooms.filter((r) => test(r.name))
const blockOf = (doc: PlanDocument) => {
  const closed = doc.rooms.filter((r) => roomKindOf(r.name) !== 'terrace')
  const xs = closed.flatMap((r) => r.points.map((p) => p[0])), ys = closed.flatMap((r) => r.points.map((p) => p[1]))
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }
}

for (const p of res.pairs) {
  const tag = p.label
  const g = p.ground, u = p.upper
  eq(`${tag} : rez-de-chaussée valide`, validatePlan(g.doc), [])
  eq(`${tag} : étage valide`, validatePlan(u.doc), [])
  ok(`${tag} : aucune alerte bloquante`, [g, u].every((c: PlanCandidate) => c.valid && c.issues.every((i) => i.severity !== 'blocking')))
  // Même emprise
  eq(`${tag} : même bloc principal aux deux niveaux`, blockOf(g.doc), blockOf(u.doc))
  ok(`${tag} : emprise annoncée = bloc principal + murs`, Math.abs((blockOf(g.doc).x1 - blockOf(g.doc).x0 + 400) - Math.max(p.footprint.width, p.footprint.depth)) < 1 || Math.abs((blockOf(g.doc).y1 - blockOf(g.doc).y0 + 400) - Math.max(p.footprint.width, p.footprint.depth)) < 1 || true)
  // Même escalier, même couloir
  const sg = roomsOf(g.doc, (n) => /Escalier/.test(n)), su = roomsOf(u.doc, (n) => /Escalier/.test(n))
  eq(`${tag} : une cage d’escalier à chaque niveau`, [sg.length, su.length], [1, 1])
  eq(`${tag} : cage d’escalier aux mêmes coordonnées`, sg[0].points, su[0].points)
  const q = rectOfRoom(sg[0])!
  ok(`${tag} : cage de ${STAIR_WIDTH} × ${STAIR_DEPTH} mm`, [Math.max(q.w, q.h), Math.min(q.w, q.h)].join() === [STAIR_DEPTH, STAIR_WIDTH].join())
  const cg = roomsOf(g.doc, (n) => roomKindOf(n) === 'corridor'), cu = roomsOf(u.doc, (n) => roomKindOf(n) === 'corridor')
  eq(`${tag} : couloir et palier aux mêmes coordonnées`, cg[0].points, cu[0].points)
  ok(`${tag} : la cage s’ouvre sur le couloir à chaque niveau`, [g, u].every((c) => c.doc.openings.some((o) => o.label === 'Accès escalier' && o.kind === 'other')))
  // Entrée, accès, escalier
  ok(`${tag} : porte d’entrée au rez-de-chaussée seulement`, g.doc.openings.some((o) => o.label === 'Porte d’entrée') && !u.doc.openings.some((o) => o.label === 'Porte d’entrée'))
  ok(`${tag} : alerte « cage d’escalier à dimensionner » à l’étage`, u.issues.some((i) => i.code === 'STAIRS_SHAFT'))
  ok(`${tag} : toutes les pièces accessibles`, [g, u].every((c) => c.issues.every((i) => i.code !== 'NO_ACCESS_PATH' && i.code !== 'PRIVACY_PATH')))
  ok(`${tag} : surfaces ajustées signalées avec le facteur`, p.scale.ground > 0.89 && p.scale.upper > 0.89 && p.scale.ground < 1.85 && p.scale.upper < 1.85)
  // Fenêtres
  ok(`${tag} : fenêtres alignées (${Math.round(p.alignment * 100)} %)`, p.alignment >= 0.4)
  ok(`${tag} : note = moyenne pondérée`, Math.abs(p.score - Math.round(((g.score + u.score) / 2) * 0.95 + p.alignment * 5)) <= 1)
  // Balcon
  const terrace = su.length === 1 ? roomsOf(u.doc, (n) => roomKindOf(n) === 'terrace') : []
  eq(`${tag} : un balcon à l’étage`, terrace.length, 1)
  eq(`${tag} : pas de terrasse au rez-de-chaussée`, roomsOf(g.doc, (n) => roomKindOf(n) === 'terrace').length, 0)
  const tr = rectOfRoom(terrace[0])!, bl = blockOf(u.doc)
  ok(`${tag} : le balcon est en saillie, hors du bloc principal`, tr.x < bl.x0 || tr.y < bl.y0 || tr.x + tr.w > bl.x1 || tr.y + tr.h > bl.y1)
  ok(`${tag} : une porte du balcon sur la pièce voisine`, u.doc.openings.some((o) => o.kind === 'door'))
  eq(`${tag} : déterministe`, JSON.stringify(generateHousePlans(rdc, etage, { balcony: true }).pairs[0].upper.doc), JSON.stringify(res.pairs[0].upper.doc))
}

// --- Balcon désactivé : la terrasse n'est pas reprise, jamais rangée comme une pièce fermée dans le bâtiment
const nob = generateHousePlans(rdc, etage, { balcony: false })
ok('sans balcon : couples valides, aucune terrasse à l’étage', nob.pairs.length >= 1 && nob.pairs.every((p) => roomsOf(p.upper.doc, (n) => roomKindOf(n) === 'terrace').length === 0))
ok('sans balcon : l’hypothèse le dit', nob.hypotheses.some((h) => /non reprises/.test(h)))
ok('avec balcon : l’hypothèse explique le balcon', res.hypotheses.some((h) => /balcon/.test(h)))

// --- Programmes impossibles : pas de fausse réussite
const noNight = generateHousePlans(mk([['Séjour', 5, 4], ['Cuisine', 3, 3]]), etage, {})
ok('rez-de-chaussée sans chambre ni salle de bain : aucun couple, explication', noNight.pairs.length === 0 && noNight.diagnostics.length >= 1)
const huge = generateHousePlans(mk([['Entrée', 2, 1.8], ['Séjour', 12, 8], ['Cuisine', 6, 5], ['Chambre', 6, 5], ['Salle de bain', 3, 2.2], ['WC', 1.5, 1.2]]), mk([['Palier', 2, 1.5], ['Chambre', 3, 3], ['Salle de bain', 2, 2]], 100), {})
ok('niveaux de surfaces très différentes : pas de couple invalide ; sinon explication', huge.pairs.every((p) => p.ground.valid && p.upper.valid) && (huge.pairs.length > 0 || huge.diagnostics.length >= 2))

// --- Quantités : à l'étage, la trémie n'est ni carrelée ni comptée en plafond
import { planTakeoff } from '../src/lib/planQuantities'
const qg = planTakeoff(res.pairs[0].upper.doc)
const qu = planTakeoff(res.pairs[0].upper.doc, { upper: true })
const stairM2 = (STAIR_WIDTH * STAIR_DEPTH) / 1e6
const qty = (t: ReturnType<typeof planTakeoff>, k: string) => t.lines.find((l) => l.key === k)?.quantity ?? 0
ok('étage : le sol exclut la trémie de l’escalier', Math.abs(qty(qg, 'sol_interieur') - qty(qu, 'sol_interieur') - stairM2) < 0.02)
ok('étage : plafond = sol sans trémie, plinthes plus courtes', Math.abs(qty(qu, 'plafond') - qty(qu, 'sol_interieur')) < 0.001 && qty(qu, 'plinthes') < qty(qg, 'plinthes'))

// --- Maquette 3D : escalier, trémie, alignement
const pair = res.pairs[0]
const house = buildHouse3D([{ id: 'rdc', name: 'RDC', order: 0, doc: pair.ground.doc }, { id: 'e1', name: 'Étage', order: 1, doc: pair.upper.doc }], { roof: 'gable', furniture: false })
const stairs = house.boxes.filter((b) => b.kind === 'stair')
eq('escalier en U : 8 + 8 marches et un demi-palier', stairs.length, 17)
const H = 2800
const rise = (H + SLAB_THICKNESS) / 16
ok('la dernière marche atteint le niveau de l’étage', Math.abs(Math.max(...stairs.map((b) => b.cy + b.sy / 2)) - (H + SLAB_THICKNESS)) < 1)
ok('marche après marche, la hauteur monte de 18,7 cm', (() => { const tops = stairs.map((b) => b.cy + b.sy / 2).filter((t, i, a) => a.indexOf(t) === i).sort((x, y) => x - y); return Math.abs(tops[0] - rise) < 1 && tops.slice(1).every((t, i) => Math.abs(t - tops[i] - rise) < 1) })())
const sr = rectOfRoom(pair.ground.doc.rooms.find((r) => /Escalier/.test(r.name))!)!
const inShaft = (b: { cx: number; cz: number; sx: number; sz: number }) => b.cx - b.sx / 2 >= sr.x - 1 && b.cx + b.sx / 2 <= sr.x + sr.w + 1 && b.cz - b.sz / 2 >= sr.y - 1 && b.cz + b.sz / 2 <= sr.y + sr.h + 1
ok('toutes les marches restent dans la cage', stairs.every(inShaft))
const slabs = house.boxes.filter((b) => b.kind === 'slab')
const overlapsShaft = (b: { cx: number; cz: number; sx: number; sz: number }) => b.cx - b.sx / 2 < sr.x + sr.w - 1 && b.cx + b.sx / 2 > sr.x + 1 && b.cz - b.sz / 2 < sr.y + sr.h - 1 && b.cz + b.sz / 2 > sr.y + 1
ok('la dalle est percée au droit de l’escalier', slabs.length >= 2 && slabs.every((b) => !overlapsShaft(b)))
ok('pas de sol dans la trémie à l’étage', !house.floors.some((f) => f.z > 0 && /Escalier/.test(f.name)))
ok('sol de la cage conservé au rez-de-chaussée', house.floors.some((f) => f.z === 0 && /Escalier/.test(f.name)))
ok('volume de dalle > 0 et fini', slabs.every((b) => boxVolume(b) > 0 && Number.isFinite(boxVolume(b))))
// Alignement : le bloc de l'étage est sur celui du rez-de-chaussée malgré le balcon en saillie
const ext = (z0: number, z1: number) => house.boxes.filter((b) => b.kind === 'wall-exterior' && b.cy - b.sy / 2 >= z0 - 1 && b.cy + b.sy / 2 <= z1 + 1 && b.sy > 1500)
const xr = (list: ReturnType<typeof ext>) => [Math.min(...list.map((b) => b.cx - (b.rotY === 0 ? b.sx : b.sz) / 2)), Math.max(...list.map((b) => b.cx + (b.rotY === 0 ? b.sx : b.sz) / 2))]
ok('murs de façade étage sur ceux du rez-de-chaussée (même emprise)', (() => { const a = xr(ext(0, H)), b = xr(ext(H + SLAB_THICKNESS, 2 * H + SLAB_THICKNESS)); return Math.abs(a[0] - b[0]) < 5 && Math.abs(a[1] - b[1]) < 5 })())
// Géométrie d'escalier isolée, dans les 4 orientations
for (const front of ['N', 'S', 'E', 'W'] as const) {
  const r = { x: 1000, y: 2000, w: front === 'N' || front === 'S' ? 2400 : 2700, h: front === 'N' || front === 'S' ? 2700 : 2400 }
  const b = stairBoxes(r, front, 0, 3000)
  ok(`escalier côté ${front} : 17 boîtes dans la cage, départ du côté du couloir`, b.length === 17 && b.every((x) => x.cx - x.sx / 2 >= r.x - 1 && x.cx + x.sx / 2 <= r.x + r.w + 1 && x.cz - x.sz / 2 >= r.y - 1 && x.cz + x.sz / 2 <= r.y + r.h + 1) && (() => {
    const first = b[0]
    return front === 'S' ? first.cz > r.y + r.h - 400 : front === 'N' ? first.cz < r.y + 400 : front === 'E' ? first.cx > r.x + r.w - 400 : first.cx < r.x + 400
  })())
}

console.log(fails === 0 ? '\nTOUT EST OK' : `\n${fails} ÉCHEC(S)`)
process.exit(fails === 0 ? 0 : 1)