// Vérifie les quantités tirées du plan (lib/planQuantities.ts) : même règle que le métré du plan, aucune perte ajoutée.
import { computeMetrics, type PlanDocument } from '../src/lib/plan'
import { generatePlanCandidates } from '../src/lib/planGenerator'
import { planTakeoff } from '../src/lib/planQuantities'

let fails = 0
function eq(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got), w = JSON.stringify(want)
  if (g === w) console.log(`OK   ${name}`)
  else { fails++; console.log(`FAIL ${name}\n     obtenu ${g}\n     attendu ${w}`) }
}
const ok = (name: string, c: boolean) => eq(name, c, true)

const q = (t: ReturnType<typeof planTakeoff>, key: string): number | undefined => t.lines.find((l) => l.key === key)?.quantity

// --- Exemple du cahier des charges : mur de 10 m × 3 m, 4 m² d'ouvertures → 26 m² nets
const wall: PlanDocument = {
  walls: [{ id: 'w1', a: [0, 0], b: [10000, 0], thickness: 200, kind: 'exterior' }],
  openings: [
    { id: 'o1', wallId: 'w1', offset: 1000, width: 1000, height: 2000, sill: 0, kind: 'door', label: 'Porte' },
    { id: 'o2', wallId: 'w1', offset: 5000, width: 1000, height: 2000, sill: 0, kind: 'window', label: 'Fenêtre' },
  ],
  rooms: [{ id: 'r1', name: 'Atelier', points: [[0, 100], [10000, 100], [10000, 3100], [0, 3100]], height: 3000 }],
}
const t0 = planTakeoff(wall)
eq('mur 10 m × 3 m − 4 m² d’ouvertures = 26 m² nets', q(t0, 'maconnerie_ext_m2'), 26)
eq('volume = 26 m² × 0,20 m', q(t0, 'maconnerie_ext_m3'), 5.2)
eq('2 menuiseries de types différents', t0.lines.filter((l) => l.group === 'menuiseries' && l.unit === 'u').map((l) => [l.label, l.quantity]), [['Porte 1,00 × 2,00 m', 1], ['Fenêtre 1,00 × 2,00 m', 1]])
eq('linteaux = (1 + 0,4) + (1 + 0,4) m', q(t0, 'linteaux'), 2.8)
ok('aucune perte ajoutée (quantités nettes)', t0.assumptions[0].includes('pertes') && t0.lines.every((l) => Number.isFinite(l.quantity) && l.quantity > 0))

// --- Plan vide
eq('plan vide : aucune ligne', planTakeoff({ walls: [], openings: [], rooms: [] }).lines, [])

// --- Plans générés : cohérence avec le métré du plan
const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const mk = (list: Array<[string, number, number]>) => list.map(([name, length, width], i) => ({ id: U(i + 1), name, length, width, height: 2.8 }))
const floor1 = mk([['Palier', 3, 2], ['Salon étage', 5, 4], ['Chambre parentale', 4.5, 3.8], ['Chambre 4', 3.5, 3.2], ['Chambre 5', 3.5, 3.2], ['Chambre 6', 3.5, 3.2], ['Salle de bain', 3, 2.2], ['WC', 1.5, 1.2], ['Terrasse', 4, 2.5]])
const rdc = mk([['Entrée', 2, 1.8], ['Séjour/Salon', 6, 4.5], ['Cuisine', 4, 3.5], ['Buanderie', 2.5, 2], ['Chambre parentale', 4.5, 3.8], ['Chambre 2', 3.5, 3.2], ['Chambre 3', 3.5, 3.2], ['Salle de bain', 3, 2.2], ['WC', 1.5, 1.2]])
for (const [name, prog] of [['RDC', rdc], ['1er étage', floor1]] as const) {
  for (const c of generatePlanCandidates(prog).candidates.filter((x) => x.valid).slice(0, 3)) {
    const t = planTakeoff(c.doc)
    const m = computeMetrics(c.doc)
    const tag = `${name} ${c.label}`
    const terrace = name === '1er étage' ? 10 : 0
    ok(`${tag} : sol + terrasse = surface au sol du métré`, Math.abs((q(t, 'sol_interieur') ?? 0) + (q(t, 'sol_terrasse') ?? 0) - m.totals.areaM2) < 0.02)
    eq(`${tag} : plafond = sol des pièces fermées`, q(t, 'plafond'), q(t, 'sol_interieur'))
    ok(`${tag} : enduit intérieur = murs nets du métré (hors terrasse)`, Math.abs((q(t, 'enduit_interieur') ?? 0) - m.rooms.filter((r) => !/terrasse/i.test(r.name)).reduce((s, r) => s + r.wallNetM2, 0)) < 0.02)
    eq(`${tag} : peinture murs = enduit intérieur`, q(t, 'peinture_murs'), q(t, 'enduit_interieur'))
    eq(`${tag} : terrasse`, q(t, 'sol_terrasse') ?? 0, terrace)
    const doors = t.lines.filter((l) => /^Porte /.test(l.label)).reduce((s, l) => s + l.quantity, 0)
    const windows = t.lines.filter((l) => /^Fenêtre /.test(l.label)).reduce((s, l) => s + l.quantity, 0)
    eq(`${tag} : portes et fenêtres = celles du métré`, [doors + t.lines.filter((l) => /^Passage /.test(l.label)).reduce((s, l) => s + l.quantity, 0), windows], [m.openings.doors + m.openings.others, m.openings.windows])
    ok(`${tag} : plinthes > 0 et inférieures au périmètre total`, (q(t, 'plinthes') ?? 0) > 0 && (q(t, 'plinthes') ?? 0) < m.rooms.reduce((s, r) => s + r.perimeterM, 0))
    ok(`${tag} : maçonnerie extérieure = longueur des murs ext. × hauteur − ouvertures (±1 %)`, (() => {
      const H = 2.8
      const holes = c.doc.openings.filter((o) => c.doc.walls.find((w) => w.id === o.wallId)?.kind === 'exterior').reduce((s, o) => s + (o.width / 1000) * (Math.min(o.sill + o.height, 2800) - o.sill) / 1000, 0)
      const want = m.walls.exteriorLengthM * H - holes
      return Math.abs((q(t, 'maconnerie_ext_m2') ?? 0) - want) / want < 0.01
    })())
    ok(`${tag} : clés uniques`, new Set(t.lines.map((l) => l.key)).size === t.lines.length)
    ok(`${tag} : déterministe`, JSON.stringify(planTakeoff(c.doc)) === JSON.stringify(t))
  }
}

console.log(fails === 0 ? '\nTOUT EST OK' : `\n${fails} ÉCHEC(S)`)
process.exit(fails === 0 ? 0 : 1)