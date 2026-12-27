// Vérifie la géométrie 3D (lib/plan3d.ts) : mêmes murs que le plan 2D, ouvertures réellement percées, sols = métré.
import { area2, computeMetrics, wallLength } from '../src/lib/plan'
import { generatePlanCandidates } from '../src/lib/planGenerator'
import { boxVolume, buildModel3D, type Box3 } from '../src/lib/plan3d'

let fails = 0
function eq(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got), w = JSON.stringify(want)
  if (g === w) console.log(`OK   ${name}`)
  else { fails++; console.log(`FAIL ${name}\n     obtenu ${g}\n     attendu ${w}`) }
}
const ok = (name: string, c: boolean) => eq(name, c, true)

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const R = (n: number, name: string, l: number, w: number) => ({ id: U(n), name, length: l, width: w, height: 2.8 })
const house = [R(1, 'Séjour', 5.5, 4), R(2, 'Cuisine', 3.5, 3), R(3, 'Chambre 1', 3.5, 3.2), R(4, 'Chambre 2', 3.2, 3), R(5, 'Salle de bain', 2.4, 2), R(6, 'WC', 1.2, 1), R(7, 'Couloir', 3, 1.1)]
const cands = generatePlanCandidates(house, { keepDimensions: true }).candidates.filter((c) => c.valid)
ok('des plans valides à tester', cands.length >= 2)

/** Un point (mm) est-il dans la matière d'une boîte (rotation autour de y comprise) ? */
function inside(b: Box3, x: number, y: number, z: number): boolean {
  const dx = x - b.cx, dz = z - b.cz
  const c = Math.cos(b.rotY), s = Math.sin(b.rotY)
  const lx = dx * c - dz * s
  const lz = dx * s + dz * c
  return Math.abs(lx) < b.sx / 2 && Math.abs(y - b.cy) < b.sy / 2 && Math.abs(lz) < b.sz / 2
}

for (const c of cands) {
  const doc = c.doc
  const tag = c.label
  const m = buildModel3D(doc)
  const H = m.height
  const walls = m.boxes.filter((b) => b.kind === 'wall-exterior' || b.kind === 'wall-interior')
  eq(`${tag} : hauteur des murs = hauteur des pièces`, H, Math.max(...doc.rooms.map((r) => r.height)))

  // Conservation du volume : murs pleins - ouvertures
  let want = 0
  for (const w of doc.walls) {
    want += wallLength(w) * w.thickness * H
    for (const o of doc.openings.filter((x) => x.wallId === w.id)) want -= o.width * (Math.min(H, o.sill + o.height) - Math.min(H, o.sill)) * w.thickness
  }
  const got = walls.reduce((s, b) => s + boxVolume(b), 0)
  ok(`${tag} : volume des murs = murs pleins - ouvertures (${Math.round(got / 1e6)} dm³)`, Math.abs(got - want) < 1)

  ok(`${tag} : une vitre par fenêtre`, m.boxes.filter((b) => b.kind === 'glass').length === doc.openings.filter((o) => o.kind === 'window').length)
  ok(`${tag} : aucune boîte dégénérée ou non finie`, m.boxes.every((b) => [b.cx, b.cy, b.cz, b.sx, b.sy, b.sz, b.rotY].every(Number.isFinite) && b.sx > 0 && b.sy > 0 && b.sz > 0))

  // Ouvertures réellement traversantes : au centre d'une porte, à 1 m de haut, aucun mur ; à côté de l'ouverture, du mur.
  let doorsClear = true, solidAround = true
  for (const o of doc.openings.filter((x) => x.kind === 'door')) {
    const w = doc.walls.find((x) => x.id === o.wallId)!
    const L = wallLength(w)
    const ux = (w.b[0] - w.a[0]) / L, uy = (w.b[1] - w.a[1]) / L
    const at = (s: number, y: number) => [w.a[0] + ux * s, y, w.a[1] + uy * s] as const
    const mid = at(o.offset + o.width / 2, 1000)
    if (walls.some((b) => inside(b, ...mid))) doorsClear = false
    const lintel = at(o.offset + o.width / 2, 2400)
    if (!walls.some((b) => inside(b, ...lintel))) solidAround = false
  }
  ok(`${tag} : le passage de chaque porte est libre`, doorsClear)
  ok(`${tag} : linteau plein au-dessus de chaque porte`, solidAround)
  let windowsOk = true
  for (const o of doc.openings.filter((x) => x.kind === 'window')) {
    const w = doc.walls.find((x) => x.id === o.wallId)!
    const L = wallLength(w)
    const ux = (w.b[0] - w.a[0]) / L, uy = (w.b[1] - w.a[1]) / L
    const px = w.a[0] + ux * (o.offset + o.width / 2), pz = w.a[1] + uy * (o.offset + o.width / 2)
    if (walls.some((b) => inside(b, px, o.sill + o.height / 2, pz))) windowsOk = false // pas de mur dans la fenêtre
    if (!walls.some((b) => inside(b, px, o.sill / 2, pz))) windowsOk = false // allège pleine dessous
  }
  ok(`${tag} : fenêtres percées avec allège`, windowsOk)

  // Sols = surfaces du métré
  const floorM2 = m.floors.reduce((s, f) => s + area2(f.points) / 2, 0) / 1e6
  ok(`${tag} : surface des sols = surface habitable du métré`, Math.abs(floorM2 - computeMetrics(doc).totals.areaM2) < 0.001)

  // Emprise et options
  ok(`${tag} : les murs restent dans l'emprise`, walls.every((b) => b.cx >= m.bounds.minX - 1 && b.cx <= m.bounds.maxX + 1 && b.cz >= m.bounds.minY - 1 && b.cz <= m.bounds.maxY + 1))
  ok(`${tag} : toit présent par défaut, retirable`, m.boxes.some((b) => b.kind === 'roof') && !buildModel3D(doc, { roof: false }).boxes.some((b) => b.kind === 'roof'))
  ok(`${tag} : mobilier retirable`, m.boxes.some((b) => b.kind === 'furniture') && !buildModel3D(doc, { furniture: false }).boxes.some((b) => b.kind === 'furniture'))
  eq(`${tag} : déterministe`, buildModel3D(doc), m)
}

// Plan vide
const empty = buildModel3D({ walls: [], openings: [], rooms: [] })
ok('plan vide : aucune boîte, pas de toit, emprise finie', empty.boxes.length === 0 && Number.isFinite(empty.bounds.maxX))

// Mur plein sans ouverture : une seule boîte aux bonnes dimensions
const single = buildModel3D({ walls: [{ id: 'w1', a: [0, 0], b: [4000, 0], thickness: 200, kind: 'exterior' }], openings: [], rooms: [] }, { roof: false })
eq('mur seul : une boîte 4000 × 2800 × 200', single.boxes.map((b) => [b.sx, b.sy, b.sz]), [[4000, 2800, 200]])

// Mur vertical : la rotation place bien la boîte le long de y
const vertical = buildModel3D({ walls: [{ id: 'w1', a: [1000, 0], b: [1000, 3000], thickness: 100, kind: 'interior' }], openings: [], rooms: [] }, { roof: false })
ok('mur vertical : centre à (1000, 1500) et rotation de -90°', Math.abs(vertical.boxes[0].cx - 1000) < 1e-6 && Math.abs(vertical.boxes[0].cz - 1500) < 1e-6 && Math.abs(vertical.boxes[0].rotY + Math.PI / 2) < 1e-9)
ok('mur vertical : un point à y=2000 est dans la matière', inside(vertical.boxes[0], 1000, 1000, 2000))

console.log(fails === 0 ? '\nTOUT EST OK' : `\n${fails} ÉCHEC(S)`)
process.exit(fails === 0 ? 0 : 1)