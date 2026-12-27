// Vérifie le modèle de plan (lib/plan.ts) : géométrie, validation, métré à partir du plan, plan de départ.
import { area2, autoPlanFromRooms, computeMetrics, isSimplePolygon, pointInPolygon, roomsOverlap, segmentsCross, segmentsTouch, validatePlan, AUTO_GAP, type PlanDocument, type Pt } from '../src/lib/plan'

let fails = 0
function eq(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got)
  const w = JSON.stringify(want)
  if (g === w) console.log(`OK   ${name}`)
  else { fails++; console.log(`FAIL ${name}\n     obtenu ${g}\n     attendu ${w}`) }
}
const ok = (name: string, cond: boolean) => eq(name, cond, true)
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v))

// --- Géométrie ---
const sq = (x: number, y: number, w: number, h: number): Pt[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]
ok('segments qui se croisent', segmentsCross([0, 0], [10, 10], [0, 10], [10, 0]))
ok('segments qui se touchent par une extrémité ne se croisent pas', !segmentsCross([0, 0], [10, 0], [10, 0], [10, 10]) && segmentsTouch([0, 0], [10, 0], [10, 0], [10, 10]))
ok('segments alignés qui se superposent se touchent', segmentsTouch([0, 0], [10, 0], [5, 0], [15, 0]))
ok('segments alignés disjoints ne se touchent pas', !segmentsTouch([0, 0], [4, 0], [5, 0], [15, 0]))
ok('rectangle simple', isSimplePolygon(sq(0, 0, 4000, 3000)))
ok('papillon (côtés croisés) refusé', !isSimplePolygon([[0, 0], [4000, 3000], [4000, 0], [0, 3000]]))
ok('points confondus refusés', !isSimplePolygon([[0, 0], [0, 0], [4000, 0], [4000, 3000]]))
ok('demi-tour sur soi-même refusé', !isSimplePolygon([[0, 0], [4000, 0], [2000, 0], [2000, 3000]]))
ok('forme en L simple', isSimplePolygon([[0, 0], [4000, 0], [4000, 2000], [2000, 2000], [2000, 4000], [0, 4000]]))
eq('point dans un polygone', [pointInPolygon([1, 1], sq(0, 0, 4, 4)), pointInPolygon([0, 2], sq(0, 0, 4, 4)), pointInPolygon([9, 9], sq(0, 0, 4, 4))], [1, 0, -1])
ok('pièces côte à côte (mur partagé) ne se chevauchent pas', !roomsOverlap(sq(0, 0, 4000, 3000), sq(4000, 0, 3000, 3000)))
ok('pièces qui se recouvrent en partie', roomsOverlap(sq(0, 0, 4000, 3000), sq(3000, 1000, 4000, 3000)))
ok('pièce contenue dans une autre', roomsOverlap(sq(0, 0, 4000, 4000), sq(1000, 1000, 1000, 1000)))
ok('pièce contenue et collée à un bord', roomsOverlap(sq(0, 0, 4000, 4000), sq(0, 0, 4000, 2000)))
ok('pièces identiques', roomsOverlap(sq(0, 0, 4000, 3000), sq(0, 0, 4000, 3000)))
ok('pièces éloignées', !roomsOverlap(sq(0, 0, 1000, 1000), sq(5000, 5000, 1000, 1000)))

// --- Plan de départ ---
const rooms = [
  { id: '11111111-1111-4111-8111-111111111111', name: 'Séjour', length: 6.4, width: 4.8, height: 2.8 },
  { id: '22222222-2222-4222-8222-222222222222', name: 'Chambre 1', length: 4, width: 3.5, height: 2.8 },
  { id: '33333333-3333-4333-8333-333333333333', name: 'Chambre 2', length: 3.6, width: 3.5, height: 2.7 },
  { id: '44444444-4444-4444-8444-444444444444', name: 'Cuisine', length: 3.2, width: 3, height: 2.8 },
]
const auto = autoPlanFromRooms(rooms)
eq('plan de départ valide', validatePlan(auto.doc), [])
eq('une pièce du plan par pièce du projet, liée à elle', auto.doc.rooms.map((r) => r.roomId), rooms.map((r) => r.id))
eq('aucune pièce écartée', auto.skipped, [])
ok('aucune ouverture inventée', auto.doc.openings.length === 0)
ok('les dimensions saisies sont conservées (la plus grande à l’horizontale)', auto.doc.rooms.every((r, i) => {
  const xs = r.points.map((p) => p[0]), ys = r.points.map((p) => p[1])
  const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys)
  const a = Math.round(rooms[i].length * 1000), b = Math.round(rooms[i].width * 1000)
  return w === Math.max(a, b) && h === Math.min(a, b)
}))
const metrics = computeMetrics(auto.doc)
eq('surface du séjour = 6,4 × 4,8', metrics.rooms[0].areaM2, 30.72)
eq('aucun côté sans mur dans un plan de départ', metrics.rooms.map((r) => r.openEdges), [0, 0, 0, 0])
ok('il existe des murs intérieurs partagés et des murs extérieurs', auto.doc.walls.some((w) => w.kind === 'interior') && auto.doc.walls.some((w) => w.kind === 'exterior'))
eq('hauteur reprise de la pièce', metrics.rooms[2].heightM, 2.7)

// Compacité : les 9 pièces d'une petite maison tiennent dans un rectangle peu vide et de proportion raisonnable.
{
  const house = [['Séjour', 5.2, 3.85], ['Cuisine', 3.2, 2.8], ['Chambre parentale', 4.2, 3.33], ['Chambre 2', 3.5, 3], ['Chambre 3', 3.5, 3], ['Salle de bain', 2.5, 2], ['WC', 1.2, 1.5], ['Couloir', 3.6, 1], ['Buanderie', 2, 1.5]]
    .map(([name, length, width], i) => ({ id: `h${i}`, name: name as string, length: length as number, width: width as number, height: 2.8 }))
  const d = autoPlanFromRooms(house).doc
  const xs = d.rooms.flatMap((r) => r.points.map((p) => p[0])), ys = d.rooms.flatMap((r) => r.points.map((p) => p[1]))
  const bw = Math.max(...xs) - Math.min(...xs), bh = Math.max(...ys) - Math.min(...ys)
  const used = d.rooms.reduce((s, r) => s + area2(r.points) / 2, 0)
  ok('maison de 9 pièces : moins de 30 % de vide dans le rectangle englobant', 1 - used / (bw * bh) < 0.3)
  ok('maison de 9 pièces : proportion entre 1 et 2', bw / bh >= 1 && bw / bh <= 2)
  eq('maison de 9 pièces : plan valide', validatePlan(d), [])
  eq('le rangement est déterministe', autoPlanFromRooms(house), autoPlanFromRooms(house))
}


// --- Mode compact : rectangle découpé sans vide, surfaces conservées, dimensions ajustées ---
{
  const sets: Record<string, Array<[string, number, number]>> = {
    maison: [['Séjour/Salon', 5, 4], ['Cuisine', 3, 3], ['Chambre parentale', 4, 3.5], ['Chambre 2', 3.5, 3], ['Chambre 3', 3.5, 3], ['Salle de bain', 2.5, 2], ['WC', 1.2, 1.5], ['Couloir', 3.6, 1], ['Buanderie', 2, 1.5]],
    f3: [['Séjour', 5, 4], ['Cuisine', 3.5, 3], ['Chambre 1', 4, 3.5], ['Chambre 2', 3.5, 3], ['Salle de bain', 2.5, 2], ['WC', 1.2, 1.5]],
  }
  const stats = (doc: PlanDocument, want: number[]) => {
    const dims = doc.rooms.map((r) => {
      const xs = r.points.map((p) => p[0]), ys = r.points.map((p) => p[1])
      return [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)]
    })
    const xs = doc.rooms.flatMap((r) => r.points.map((p) => p[0])), ys = doc.rooms.flatMap((r) => r.points.map((p) => p[1]))
    const used = dims.reduce((t, [w, h]) => t + w * h, 0)
    return {
      maxAreaError: Math.max(...dims.map(([w, h], i) => Math.abs((w * h) / 1e6 - want[i]) / want[i])),
      maxRatio: Math.max(...dims.map(([w, h]) => Math.max(w / h, h / w))),
      waste: 1 - used / ((Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys))),
    }
  }
  for (const [label, set] of Object.entries(sets)) {
    const rs = set.map(([name, length, width], i) => ({ id: `c${i}`, name, length, width, height: 2.8 }))
    const r = autoPlanFromRooms(rs, 'compact')
    const st = stats(r.doc, set.map(([, l, w]) => l * w))
    ok(`${label} : le mode compact s’applique`, r.adjusted)
    ok(`${label} : plan valide`, validatePlan(r.doc).length === 0)
    ok(`${label} : surface de chaque pièce conservée à 0,2 % près`, st.maxAreaError < 0.002)
    ok(`${label} : aucune pièce plus allongée que 2,5 contre 1`, st.maxRatio <= 2.5)
    ok(`${label} : moins de 12 % de vide (les murs seulement)`, st.waste < 0.12)
    ok(`${label} : peu de murs (alignés et fusionnés)`, r.doc.walls.length <= 14)
    eq(`${label} : toutes les pièces restent liées à leur pièce`, r.doc.rooms.map((x) => x.name), set.map(([n]) => n))
    eq(`${label} : déterministe`, autoPlanFromRooms(rs, 'compact'), r)
    const m = computeMetrics(r.doc)
    eq(`${label} : aucun côté sans mur`, m.rooms.map((x) => x.openEdges), set.map(() => 0))
  }
  // Jour d'un côté, nuit de l'autre : les chambres et sanitaires sont regroupés (même moitié du plan).
  const house = autoPlanFromRooms(sets.maison.map(([name, length, width], i) => ({ id: `z${i}`, name, length, width, height: 2.8 })), 'compact').doc
  const center = (name: string) => { const r = house.rooms.find((x) => x.name === name)!; return [r.points.reduce((t, p) => t + p[0], 0) / 4, r.points.reduce((t, p) => t + p[1], 0) / 4] }
  const bedrooms = ['Chambre parentale', 'Chambre 2', 'Chambre 3'].map(center)
  const dayRooms = ['Séjour/Salon', 'Cuisine'].map(center)
  ok('zones : séjour et cuisine du même côté, loin des chambres', Math.hypot(dayRooms[0][0] - dayRooms[1][0], dayRooms[0][1] - dayRooms[1][1]) < Math.hypot(dayRooms[0][0] - bedrooms[2][0], dayRooms[0][1] - bedrooms[2][1]) + 1)
  // Moins de trois pièces : dimensions exactes.
  const two = autoPlanFromRooms([{ id: 'a', name: 'Séjour', length: 5, width: 4, height: 2.8 }, { id: 'b', name: 'Chambre', length: 3.5, width: 3, height: 2.8 }], 'compact')
  ok('deux pièces : retour aux dimensions exactes, signalé', !two.adjusted && validatePlan(two.doc).length === 0)
  eq('le mode exact ne change rien', autoPlanFromRooms(sets.f3.map(([name, length, width], i) => ({ id: `e${i}`, name, length, width, height: 2.8 })), 'exact').adjusted, false)
  // Aléatoire : toujours un plan valide, surfaces conservées quand le mode compact s'applique.
  let seed2 = 11
  const rnd2 = () => { seed2 = (seed2 * 1103515245 + 12345) & 0x7fffffff; return seed2 / 0x7fffffff }
  const names = ['Séjour', 'Cuisine', 'Chambre', 'Salle de bain', 'WC', 'Bureau', 'Couloir', 'Buanderie', 'Garage', 'Salon']
  let allOk = true
  let compactCount = 0
  for (let n = 0; n < 80; n++) {
    const count = 3 + Math.floor(rnd2() * 8)
    const rs = Array.from({ length: count }, (_, i) => ({ id: `q${n}-${i}`, name: `${names[Math.floor(rnd2() * names.length)]} ${i}`, length: Math.round((1.4 + rnd2() * 5) * 100) / 100, width: Math.round((1.2 + rnd2() * 4) * 100) / 100, height: 2.8 }))
    const r = autoPlanFromRooms(rs, 'compact')
    const errs = validatePlan(r.doc)
    if (errs.length > 0) { allOk = false; console.log('  invalide :', JSON.stringify(rs.map((x) => [x.name, x.length, x.width])), errs.slice(0, 2)) }
    if (r.adjusted) {
      compactCount++
      const st = stats(r.doc, rs.map((x) => x.length * x.width))
      if (st.maxAreaError > 0.003) { allOk = false; console.log('  surface :', st.maxAreaError) }
    }
  }
  ok('80 jeux de pièces aléatoires en mode compact : tous valides, surfaces conservées', allOk)
  ok('le mode compact s’applique à la grande majorité des jeux', compactCount >= 60)
}

const single = autoPlanFromRooms([{ id: 'x', name: 'Chambre', length: 4, width: 3.5, height: 2.8 }])
eq('une pièce : quatre murs extérieurs', [single.doc.walls.length, single.doc.walls.every((w) => w.kind === 'exterior')], [4, true])
const sm = computeMetrics(single.doc)
eq('une pièce : 14 m², périmètre 15 m, murs bruts 42 m²', [sm.rooms[0].areaM2, sm.rooms[0].perimeterM, sm.rooms[0].wallGrossM2, sm.rooms[0].wallNetM2], [14, 15, 42, 42])
eq('une pièce : volume 39,2 m³', sm.rooms[0].volumeM3, 39.2)
eq('plan sans pièce valide', autoPlanFromRooms([{ id: 'z', name: 'Vide', length: 0, width: 3, height: 2.8 }]).skipped, ['Vide'])

// Jeu aléatoire : le plan de départ est TOUJOURS valide.
let seed = 7
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff }
let allValid = true
for (let n = 0; n < 60; n++) {
  const set = Array.from({ length: 1 + Math.floor(rnd() * 9) }, (_, i) => ({ id: `id${n}-${i}`, name: `Pièce ${i}`, length: Math.round((1 + rnd() * 9) * 100) / 100, width: Math.round((1 + rnd() * 7) * 100) / 100, height: 2.8 }))
  const errs = validatePlan(autoPlanFromRooms(set).doc)
  if (errs.length > 0) { allValid = false; console.log('  invalide :', JSON.stringify(set), errs.slice(0, 2)) }
}
ok('60 plans de départ aléatoires : tous valides', allValid)

// --- Ouvertures et métré ---
const withDoor = clone(single.doc)
const south = withDoor.walls.find((w) => w.a[1] === w.b[1] && w.a[1] > 1000)!
withDoor.openings.push({ id: 'o1', wallId: south.id, offset: 1000, width: 900, height: 2100, sill: 0, kind: 'door' })
withDoor.openings.push({ id: 'o2', wallId: withDoor.walls.find((w) => w.a[0] === w.b[0] && w.a[0] < 0)!.id, offset: 800, width: 1200, height: 1200, sill: 900, kind: 'window' })
eq('plan avec porte et fenêtre valide', validatePlan(withDoor), [])
const dm = computeMetrics(withDoor)
eq('ouvertures : 0,9 × 2,1 + 1,2 × 1,2 = 3,33 m²', dm.rooms[0].openingsM2, 3.33)
eq('murs nets = 42 − 3,33', dm.rooms[0].wallNetM2, 38.67)
eq('décompte des ouvertures', dm.openings, { doors: 1, windows: 1, others: 0 })
eq('longueur des murs extérieurs : 2 × 4,2 + 2 × 3,7 = 15,8 m', dm.walls, { exteriorLengthM: 15.8, interiorLengthM: 0 })

// Une porte dans le mur PARTAGÉ compte pour les deux pièces.
const two = autoPlanFromRooms([{ id: 'a', name: 'A', length: 4, width: 3, height: 2.8 }, { id: 'b', name: 'B', length: 4, width: 3, height: 2.8 }])
ok('le plan de deux pièces comporte un mur intérieur', two.doc.walls.some((w) => w.kind === 'interior'))
const shared = two.doc.walls.find((w) => w.kind === 'interior')!
two.doc.openings.push({ id: 'p', wallId: shared.id, offset: 500, width: 900, height: 2100, sill: 0, kind: 'door' })
const tm = computeMetrics(two.doc)
eq('porte du mur partagé : 1,89 m² déduits des deux pièces', tm.rooms.map((r) => r.openingsM2), [1.89, 1.89])

// Hauteur de pièce plus basse que l'ouverture : seule la partie dans la pièce compte.
const low = clone(withDoor)
low.rooms[0].height = 2000
eq('porte plus haute que la pièce : limitée à la hauteur', computeMetrics(low).rooms[0].openingsM2, 0.9 * 2 + 1.2 * 1.1)

// Un mur retiré : un côté sans mur est signalé.
const open = clone(single.doc)
open.walls.pop()
eq('côté sans mur signalé', computeMetrics(open).rooms[0].openEdges, 1)

// --- Validation : chaque règle refuse ce qu'elle doit refuser ---
const base = (): PlanDocument => clone(withDoor)
const bad = (name: string, mutate: (d: PlanDocument) => void, expected: string) => {
  const d = base()
  mutate(d)
  const errs = validatePlan(d)
  ok(`refus : ${name}`, errs.some((e) => e.includes(expected)))
}
eq('plan mal formé', validatePlan({ walls: 'x' }), ['Le plan est mal formé.'])
eq('null', validatePlan(null), ['Le plan est mal formé.'])
bad('identifiant de mur en double', (d) => { d.walls[1].id = d.walls[0].id }, 'Identifiant de mur invalide ou en double')
bad('identifiant avec caractère interdit', (d) => { d.walls[0].id = 'w 1' }, 'Identifiant de mur invalide')
bad('coordonnée non entière', (d) => { d.walls[0].a = [0.5, 0] }, 'coordonnées invalides')
bad('coordonnée hors limite', (d) => { d.walls[0].b = [300000, 0] }, 'coordonnées invalides')
bad('mur trop court', (d) => { d.walls[0].b = [d.walls[0].a[0] + 50, d.walls[0].a[1]] }, 'longueur inférieure')
bad('épaisseur invalide', (d) => { d.walls[0].thickness = 10 }, 'épaisseur invalide')
bad('type de mur invalide', (d) => { (d.walls[0] as { kind: string }).kind = 'x' }, 'type invalide')
bad('murs superposés', (d) => { d.walls.push({ ...d.walls[0], id: 'dup' }) }, 'se superposent')
bad('ouverture sur un mur inconnu', (d) => { d.openings[0].wallId = 'nope' }, 'mur introuvable')
bad('ouverture trop étroite', (d) => { d.openings[0].width = 100 }, 'dimensions invalides')
bad('ouverture qui dépasse du mur', (d) => { d.openings[0].offset = 4000 }, 'dépasse du mur')
bad('ouverture à position négative', (d) => { d.openings[0].offset = -5 }, 'position invalide')
bad('ouvertures qui se chevauchent', (d) => { d.openings.push({ ...d.openings[0], id: 'o3', offset: d.openings[0].offset + 100 }) }, 'chevauche')
bad('pièce sans nom', (d) => { d.rooms[0].name = '   ' }, 'nom manquant')
bad('pièce à 2 points', (d) => { d.rooms[0].points = [[0, 0], [1000, 0]] }, 'au moins 3 points')
bad('pièce en papillon', (d) => { d.rooms[0].points = [[0, 0], [4000, 3000], [4000, 0], [0, 3000]] }, 'polygone invalide')
bad('pièce minuscule', (d) => { d.rooms[0].points = sq(0, 0, 500, 500) }, 'surface inférieure')
bad('hauteur de pièce invalide', (d) => { d.rooms[0].height = 500 }, 'hauteur invalide')
bad('lien de pièce invalide', (d) => { d.rooms[0].roomId = 'pas-un-uuid' }, 'lien vers une pièce')
bad('pièce liée deux fois', (d) => { d.rooms.push({ ...clone(d.rooms[0]), id: 'rr', points: sq(20000, 0, 3000, 3000), roomId: '11111111-1111-4111-8111-111111111111' }); d.rooms[0].roomId = '11111111-1111-4111-8111-111111111111' }, 'liée deux fois')
bad('pièces qui se chevauchent', (d) => { d.rooms.push({ id: 'rr', name: 'Doublon', points: sq(1000, 1000, 2000, 2000), height: 2800 }) }, 'se chevauchent')

const many = clone(single.doc)
many.walls = Array.from({ length: 401 }, (_, i) => ({ id: `m${i}`, a: [i * 10, 0] as Pt, b: [i * 10, 1000] as Pt, thickness: 100, kind: 'interior' as const }))
eq('trop de murs', validatePlan(many), ['Trop de murs (400 au plus).'])
ok('au plus 20 erreurs renvoyées', (() => { const d = base(); d.walls = d.walls.map((w) => ({ ...w, thickness: 1 })); for (let i = 0; i < 30; i++) d.walls.push({ id: `z${i}`, a: [0, 0], b: [1, 1], thickness: 1, kind: 'interior' }); return validatePlan(d).length === 20 })())
ok('espace du plan : écart = épaisseur de mur', AUTO_GAP === 200)

console.log(fails === 0 ? '\nTOUT EST OK' : `\n${fails} ÉCHEC(S)`)
process.exit(fails === 0 ? 0 : 1)