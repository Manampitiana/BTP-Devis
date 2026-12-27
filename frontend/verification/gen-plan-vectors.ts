// Produit les cas que le SERVEUR rejoue (backend/tests/Unit/PlanVectorsTest.php) : les valeurs attendues viennent du code
// TypeScript (lib/plan.ts). Si les deux divergent, le test PHP échoue.
//
//   npx tsx verification/gen-plan-vectors.ts      # écrit ../backend/tests/Fixtures/plan_vectors.json
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { autoPlanFromRooms, computeMetrics, isSimplePolygon, pointInPolygon, roomsOverlap, validatePlan, wallLength, type PlanDocument, type Pt } from '../src/lib/plan'

function mulberry32(seed: number) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const rnd = mulberry32(20261211)
const int = (min: number, max: number) => min + Math.floor(rnd() * (max - min + 1))
const pick = <T,>(xs: readonly T[]): T => xs[int(0, xs.length - 1)]
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v))
const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`

/** Un plan valide : plan de départ de pièces aléatoires, plus des ouvertures posées sans chevauchement. */
function randomPlan(): PlanDocument {
  const source = Array.from({ length: int(1, 6) }, (_, i) => ({
    id: uuid(i + 1), name: pick(['Séjour', 'Chambre', 'Cuisine', 'Salle d’eau', 'Bureau']) + ` ${i + 1}`,
    length: int(150, 900) / 100, width: int(150, 700) / 100, height: pick([2.5, 2.7, 2.8, 3]),
  }))
  const { doc } = autoPlanFromRooms(source)
  const placed = new Map<string, Array<[number, number]>>()
  for (let k = 0; k < int(0, 8); k++) {
    const wall = pick(doc.walls)
    const len = wallLength(wall)
    const width = pick([600, 800, 900, 1200, 1500])
    if (width + 200 > len) continue
    const offset = int(0, Math.floor(len - width))
    const taken = placed.get(wall.id) ?? []
    if (taken.some(([a, b]) => offset < b && a < offset + width)) continue
    taken.push([offset, offset + width])
    placed.set(wall.id, taken)
    const kind = pick(['door', 'window', 'other'] as const)
    doc.openings.push({ id: `o${doc.openings.length + 1}`, wallId: wall.id, offset, width, height: kind === 'door' ? 2100 : pick([900, 1200, 1500]), sill: kind === 'window' ? pick([600, 900, 1100]) : 0, kind, ...(rnd() < 0.3 ? { label: 'Repère' } : {}) })
  }
  if (rnd() < 0.15 && doc.walls.length > 4) {
    // Plan incomplet : un mur retiré, les ouvertures de ce mur aussi.
    const removed = doc.walls.splice(int(0, doc.walls.length - 1), 1)[0]
    doc.openings = doc.openings.filter((o) => o.wallId !== removed.id)
  }
  return doc
}

const MUTATIONS: Array<(d: PlanDocument) => void> = [
  (d) => { if (d.walls.length > 1) d.walls[1].id = d.walls[0].id },
  (d) => { d.walls[0].id = 'mur 1' },
  (d) => { d.walls[0].a = [d.walls[0].a[0] + 0.5, d.walls[0].a[1]] as Pt },
  (d) => { d.walls[0].b = [300000, 0] },
  (d) => { d.walls[0].b = [d.walls[0].a[0] + 40, d.walls[0].a[1]] },
  (d) => { d.walls[0].thickness = pick([0, 10, 1001, 150.5]) },
  (d) => { (d.walls[0] as { kind: string }).kind = 'cloison' },
  (d) => { d.walls.push({ ...clone(d.walls[0]), id: 'dup' }) },
  (d) => { if (d.openings.length) d.openings[0].wallId = 'inconnu' },
  (d) => { if (d.openings.length) d.openings[0].width = pick([100, 7000, 900.5]) },
  (d) => { if (d.openings.length) d.openings[0].offset = pick([-1, 100000]) },
  (d) => { if (d.openings.length) d.openings[0].sill = pick([-5, 3500]) },
  (d) => { if (d.openings.length) (d.openings[0] as { kind: string }).kind = 'porte' },
  (d) => { if (d.openings.length) d.openings.push({ ...clone(d.openings[0]), id: 'ov', offset: d.openings[0].offset + 50 }) },
  (d) => { if (d.openings.length) (d.openings[0] as { label: unknown }).label = 'x'.repeat(101) },
  (d) => { d.rooms[0].name = pick(['', '   ', 'x'.repeat(191)]) },
  (d) => { d.rooms[0].points = [[0, 0], [1000, 0]] },
  (d) => { const p = d.rooms[0].points; d.rooms[0].points = [p[0], p[2], p[1], p[3]] },
  (d) => { d.rooms[0].points = [[0, 0], [500, 0], [500, 500], [0, 500]] },
  (d) => { d.rooms[0].height = pick([100, 7000, 2800.5]) },
  (d) => { (d.rooms[0] as { roomId: string }).roomId = 'pas-un-uuid' },
  (d) => { if (d.rooms.length > 1) d.rooms[1].roomId = d.rooms[0].roomId },
  (d) => { if (d.rooms.length > 1) d.rooms[1].points = d.rooms[0].points.map((p): Pt => [p[0] + 100, p[1] + 100]) },
  (d) => { d.rooms.push({ id: 'rx', name: 'Doublon', points: clone(d.rooms[0].points), height: 2800 }) },
  (d) => { (d as unknown as { walls: unknown }).walls = 'x' },
  (d) => { (d.rooms[0] as unknown as { points: unknown }).points = 'x' },
  (d) => { (d.walls[0] as unknown as { a: unknown }).a = [1, 'x'] },
]

const validations: Array<{ doc: unknown; expected: string[] }> = []
const metricsCases: Array<{ doc: PlanDocument; expected: unknown }> = []
for (let i = 0; i < 70; i++) {
  const doc = randomPlan()
  const errs = validatePlan(doc)
  validations.push({ doc, expected: errs })
  if (errs.length === 0) metricsCases.push({ doc, expected: computeMetrics(doc) })
}
for (let i = 0; i < 160; i++) {
  const doc = randomPlan()
  for (let m = 0; m < int(1, 2); m++) pick(MUTATIONS)(doc)
  validations.push({ doc, expected: validatePlan(doc) })
}
validations.push({ doc: null, expected: validatePlan(null) }, { doc: [], expected: validatePlan([]) }, { doc: { walls: [], openings: [], rooms: [] }, expected: validatePlan({ walls: [], openings: [], rooms: [] }) })

// Géométrie pure sur de petits polygones.
const polys: Array<{ points: Pt[]; simple: boolean }> = []
for (let i = 0; i < 160; i++) {
  const n = int(3, 6)
  const points = Array.from({ length: n }, (): Pt => [int(0, 8) * 500, int(0, 8) * 500])
  polys.push({ points, simple: isSimplePolygon(points) })
}
const overlaps: Array<{ a: Pt[]; b: Pt[]; expected: boolean }> = []
const rect = (): Pt[] => { const x = int(0, 6) * 500, y = int(0, 6) * 500, w = int(1, 4) * 500, h = int(1, 4) * 500; return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] }
for (let i = 0; i < 200; i++) { const a = rect(), b = rect(); overlaps.push({ a, b, expected: roomsOverlap(a, b) }) }
for (let i = 0; i < 60; i++) { const a = polys[i].points, b = polys[i + 60].points; if (polys[i].simple && polys[i + 60].simple) overlaps.push({ a, b, expected: roomsOverlap(a, b) }) }
const inside: Array<{ pt: Pt; poly: Pt[]; expected: number }> = []
for (let i = 0; i < 120; i++) { const poly = pick(polys.filter((p) => p.simple)).points; const pt: Pt = [int(0, 8) * 250, int(0, 8) * 250]; inside.push({ pt, poly, expected: pointInPolygon(pt, poly) }) }

const out = resolve(process.argv[2] ?? '../backend/tests/Fixtures/plan_vectors.json')
mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, JSON.stringify({ generatedBy: 'frontend/verification/gen-plan-vectors.ts', validations, metrics: metricsCases, polys, overlaps, inside }))
console.log(`OK  ${validations.length} validations (${validations.filter((v) => v.expected.length === 0).length} valides), ${metricsCases.length} métrés, ${polys.length} polygones, ${overlaps.length} chevauchements, ${inside.length} points -> ${out}`)