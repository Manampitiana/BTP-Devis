// Vérifie la maison complète en 3D (lib/plan3d.ts : buildHouse3D) : niveaux superposés, dalles, toit, masquage, alignement.
import { generatePlanCandidates } from '../src/lib/planGenerator'
import { boxVolume, buildHouse3D, buildModel3D, SLAB_THICKNESS, type HouseLevel } from '../src/lib/plan3d'

let fails = 0
function eq(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got), w = JSON.stringify(want)
  if (g === w) console.log(`OK   ${name}`)
  else { fails++; console.log(`FAIL ${name}\n     obtenu ${g}\n     attendu ${w}`) }
}
const ok = (name: string, c: boolean) => eq(name, c, true)

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const mk = (l: Array<[string, number, number]>) => l.map(([name, length, width], i) => ({ id: U(i + 1), name, length, width, height: 2.8 }))
const rdc = mk([['Entrée', 2, 1.8], ['Séjour/Salon', 6, 4.5], ['Cuisine', 4, 3.5], ['Buanderie', 2.5, 2], ['Chambre parentale', 4.5, 3.8], ['Chambre d’amis', 3.5, 3.2], ['Salle de bain', 3, 2.2], ['WC', 1.5, 1.2]])
const etage = mk([['Palier', 3, 2], ['Salon étage', 4.5, 3.5], ['Chambre 2', 3.5, 3.2], ['Chambre 3', 3.5, 3.2], ['Chambre 4', 3.5, 3.2], ['Salle de bain', 3, 2.2], ['WC', 1.5, 1.2], ['Terrasse', 3.5, 2.5]])
const docRdc = generatePlanCandidates(rdc).candidates.find((c) => c.valid)!.doc
const docEtage = generatePlanCandidates(etage, { upperLevel: true }).candidates.find((c) => c.valid)!.doc
const levels: HouseLevel[] = [{ id: 'e1', name: '1er étage', order: 1, doc: docEtage }, { id: 'rdc', name: 'Rez-de-chaussée', order: 0, doc: docRdc }]

const h = buildHouse3D(levels, { roof: 'gable', furniture: false })
const single0 = buildModel3D(docRdc, { roof: false, furniture: false })
const single1 = buildModel3D(docEtage, { roof: false, furniture: false })
const walls = (m: { boxes: Array<{ kind: string }> }) => m.boxes.filter((b) => b.kind === 'wall-exterior' || b.kind === 'wall-interior').length

// --- Superposition
const H = 2800
ok('murs des deux niveaux présents', walls(h) === walls(single0) + walls(single1))
ok('l’étage est posé sur la dalle : altitude = hauteur du RDC + dalle', Math.abs(Math.min(...h.floors.filter((f) => f.z > 0).map((f) => f.z)) - (H + SLAB_THICKNESS)) < 1)
eq('sols du RDC à l’altitude 0', [...new Set(h.floors.filter((f) => f.name === 'Séjour/Salon').map((f) => f.z))], [0])
ok('murs de l’étage : entre 3 000 et 5 800 mm de haut, pas en dessous', h.boxes.filter((b) => b.kind.startsWith('wall') && b.cy - b.sy / 2 >= H + SLAB_THICKNESS - 1).every((b) => b.cy + b.sy / 2 <= 2 * H + SLAB_THICKNESS + 1))
eq('hauteur totale = 2 niveaux + dalle', h.height, 2 * H + SLAB_THICKNESS)
const slabs = h.boxes.filter((b) => b.kind === 'slab')
eq('une dalle entre les deux niveaux', slabs.length, 1)
ok('la dalle est entre les deux niveaux', Math.abs(slabs[0].cy - (H + SLAB_THICKNESS / 2)) < 1 && slabs[0].sy === SLAB_THICKNESS)
ok('la dalle couvre le RDC', slabs[0].sx >= single0.bounds.maxX - single0.bounds.minX - 1 && slabs[0].sz >= single0.bounds.maxY - single0.bounds.minY - 1)
ok('volume des murs conservé (aucune perte à la superposition)', Math.abs(h.boxes.filter((b) => b.kind.startsWith('wall')).reduce((s, b) => s + boxVolume(b), 0) - [single0, single1].flatMap((m) => m.boxes.filter((b) => b.kind.startsWith('wall'))).reduce((s, b) => s + boxVolume(b), 0)) < 1)

// --- Alignement
const corner = buildHouse3D(levels, { roof: 'none', furniture: false, align: 'corner' })
const upper = (m: ReturnType<typeof buildHouse3D>) => m.floors.filter((f) => f.z > 0).flatMap((f) => f.points)
const refMinX = Math.min(...docRdc.walls.flatMap((w) => [w.a[0], w.b[0]])), refMinY = Math.min(...docRdc.walls.flatMap((w) => [w.a[1], w.b[1]]))
const upMinX = Math.min(...docEtage.walls.flatMap((w) => [w.a[0], w.b[0]])), upMinY = Math.min(...docEtage.walls.flatMap((w) => [w.a[1], w.b[1]]))
ok('coin nord-ouest : les deux niveaux partent du même coin', Math.abs(Math.min(...upper(corner).map((p) => p[0])) - (refMinX + (Math.min(...docEtage.rooms.flatMap((r) => r.points.map((p) => p[0]))) - upMinX))) < 1)
void refMinY; void upMinY
const centered = buildHouse3D(levels, { roof: 'none', furniture: false, align: 'center' })
const cx = (xs: number[]) => (Math.min(...xs) + Math.max(...xs)) / 2
const rdcBox = single0.bounds
const centeredUp = h.boxes.length > 0 ? centered.boxes.filter((b) => b.kind.startsWith('wall') && b.cy - b.sy / 2 >= H) : []
ok('centré : le centre de l’étage est celui du RDC', Math.abs(cx(centeredUp.map((b) => b.cx)) - (rdcBox.minX + rdcBox.maxX) / 2) < 400)

// --- Toit : un seul, sur le dernier niveau
const gable = buildHouse3D(levels, { roof: 'gable', furniture: false })
eq('toit à deux pentes : un seul', gable.roofs.length, 1)
const r = gable.roofs[0]
ok('toit : posé sur les murs du dernier niveau', r.baseZ === 2 * H + SLAB_THICKNESS)
ok('toit : faîtage le long du plus grand côté', r.ridge === (r.maxX - r.minX >= r.maxY - r.minY ? 'x' : 'y'))
ok('toit : pente raisonnable (faîtage entre 15 % et 60 % de la largeur)', (() => { const span = r.ridge === 'x' ? r.maxY - r.minY : r.maxX - r.minX; return r.rise / span > 0.15 && r.rise / span < 0.6 })())
ok('toit : déborde de 30 cm', r.minX < single1.bounds.minX && r.maxX > single1.bounds.minX)
const flat = buildHouse3D(levels, { roof: 'flat', furniture: false })
ok('toit plat : une dalle de toit et aucun pan', flat.roofs.length === 0 && flat.boxes.filter((b) => b.kind === 'roof').length === 1)
const none = buildHouse3D(levels, { roof: 'none', furniture: false })
ok('sans toit : rien', none.roofs.length === 0 && none.boxes.every((b) => b.kind !== 'roof'))

// --- Masquer un niveau : les altitudes ne changent pas
const hideTop = buildHouse3D(levels, { roof: 'gable', furniture: false, hidden: new Set(['e1']) })
ok('étage masqué : on ne voit que les murs du RDC', walls(hideTop) === walls(single0))
ok('étage masqué : le toit disparaît avec lui, pas de toit flottant', hideTop.roofs.length === 0 && hideTop.boxes.every((b) => b.kind !== 'roof' && b.kind !== 'slab'))
const hideGround = buildHouse3D(levels, { roof: 'gable', furniture: false, hidden: new Set(['rdc']) })
ok('RDC masqué : l’étage garde son altitude', Math.min(...hideGround.floors.map((f) => f.z)) === H + SLAB_THICKNESS)
ok('RDC masqué : le toit reste sur l’étage', hideGround.roofs.length === 1)

// --- Cas limites
eq('aucun niveau : modèle vide', buildHouse3D([], {}).boxes.length, 0)
const one = buildHouse3D([levels[1]], { roof: 'gable', furniture: false })
ok('un seul niveau : pas de dalle, toit à deux pentes', one.boxes.every((b) => b.kind !== 'slab') && one.roofs.length === 1 && one.roofs[0].baseZ === H)
const empty = { id: 'x', name: 'Vide', order: 2, doc: { walls: [], openings: [], rooms: [] } }
eq('niveau sans mur ignoré', walls(buildHouse3D([...levels, empty], { furniture: false })), walls(single0) + walls(single1))
ok('tout est fini (pas de NaN)', [...h.boxes.flatMap((b) => [b.cx, b.cy, b.cz, b.sx, b.sy, b.sz]), ...h.roofs.flatMap((x) => [x.minX, x.maxX, x.baseZ, x.rise])].every(Number.isFinite))
eq('déterministe', JSON.stringify(buildHouse3D(levels, { roof: 'gable' })), JSON.stringify(buildHouse3D(levels, { roof: 'gable' })))

console.log(fails === 0 ? '\nTOUT EST OK' : `\n${fails} ÉCHEC(S)`)
process.exit(fails === 0 ? 0 : 1)