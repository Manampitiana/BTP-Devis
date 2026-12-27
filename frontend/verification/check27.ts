// Vérifie le plan de départ (lib/planStart.ts) et les suggestions d'ouvrages (lib/planWorkSuggestions.ts).
import { validatePlan } from '../src/lib/plan'
import { planTakeoff } from '../src/lib/planQuantities'
import { startingPlan } from '../src/lib/planStart'
import { suggestAll, suggestWork, workMismatch } from '../src/lib/planWorkSuggestions'
import type { WorkItem } from '../src/types/works'

let fails = 0
function eq(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got), w = JSON.stringify(want)
  if (g === w) console.log(`OK   ${name}`)
  else { fails++; console.log(`FAIL ${name}\n     obtenu ${g}\n     attendu ${w}`) }
}
const ok = (name: string, c: boolean) => eq(name, c, true)

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const mk = (list: Array<[string, number, number]>) => list.map(([name, length, width], i) => ({ id: U(i + 1), name, length, width, height: 2.8 }))
const rdc = mk([['Entrée', 2, 1.8], ['Séjour/Salon', 6, 4.5], ['Cuisine', 4, 3.5], ['Buanderie', 2.5, 2], ['Chambre parentale', 4.5, 3.8], ['Chambre 2', 3.5, 3.2], ['Chambre 3', 3.5, 3.2], ['Salle de bain', 3, 2.2], ['WC', 1.5, 1.2]])

// --- Plan de départ
const s = startingPlan(rdc)
eq('RDC : plan de départ à couloir central', s.source, 'couloir')
ok('RDC : bonne note (≥ 80) et surfaces ajustées signalées', (s.score ?? 0) >= 80 && s.adjusted)
eq('RDC : plan valide', validatePlan(s.doc), [])
ok('RDC : portes et fenêtres déjà posées', s.doc.openings.some((o) => o.kind === 'door') && s.doc.openings.some((o) => o.kind === 'window'))
ok('RDC : toutes les pièces du projet sont dans le plan', rdc.every((r) => s.doc.rooms.some((x) => x.roomId === r.id)))
const small = startingPlan(mk([['Séjour', 5, 4], ['Chambre', 3.5, 3.2]]))
ok('2 pièces : un plan valide est quand même proposé', validatePlan(small.doc).length === 0 && small.doc.rooms.length === 2)
const none = startingPlan([])
eq('aucune pièce : plan vide', [none.doc.walls.length, none.doc.rooms.length, none.source], [0, 0, 'simple'])
const bad = startingPlan([...rdc.slice(0, 3), { id: U(99), name: 'Cave', length: 0, width: 2, height: 2.8 }])
eq('pièce sans dimension : signalée', bad.skipped, ['Cave'])
eq('déterministe', JSON.stringify(startingPlan(rdc).doc), JSON.stringify(s.doc))

// --- Suggestions d'ouvrages
const w = (id: string, name: string, unit: WorkItem['unit'], recipeStatus = 'validee'): WorkItem => ({ id, code: id.toUpperCase(), name, categoryId: 'c', unit, measureMethod: '', structural: false, components: [], recipeStatus } as WorkItem)
const catalogue = [
  w('go01', 'Mortier', 'm3'), w('go02', 'Maçonnerie de parpaings de 15', 'm3'), w('rv01', 'Pose de carrelage 60 × 60', 'm2'),
  w('rv02', 'Enduit au mortier de ciment', 'm2'), w('pp01', 'Peinture acrylique, 2 couches', 'm2'), w('mn01', 'Porte intérieure isoplane', 'u'),
  w('mn02', 'Fenêtre alu 120 × 120', 'u'), w('pr01', 'Implantation et piquetage', 'forfait'),
]
const takeoff = planTakeoff(s.doc)
const line = (k: string) => takeoff.lines.find((l) => l.key === k)!
eq('sol → carrelage', suggestWork(line('sol_interieur'), catalogue)?.id, 'rv01')
eq('murs intérieurs en m³ → maçonnerie (jamais « Mortier »)', suggestWork(line('maconnerie_ext_m3'), catalogue)?.id, 'go02')
eq('enduit → enduit', suggestWork(line('enduit_interieur'), catalogue)?.id, 'rv02')
eq('peinture → peinture', suggestWork(line('peinture_murs'), catalogue)?.id, 'pp01')
eq('portes → porte', suggestWork(takeoff.lines.find((l) => l.key.startsWith('menuiserie:door'))!, catalogue)?.id, 'mn01')
eq('fenêtres → fenêtre', suggestWork(takeoff.lines.find((l) => l.key.startsWith('menuiserie:window'))!, catalogue)?.id, 'mn02')
eq('aucun ouvrage de la bonne unité : pas de suggestion', suggestWork(line('maconnerie_ext_m3'), [w('go01', 'Mortier', 'm3')]), undefined)
eq('unité différente jamais suggérée', suggestWork(line('sol_interieur'), [w('x', 'Carrelage', 'm3')]), undefined)
eq('recette validée préférée', suggestWork(line('peinture_murs'), [w('pa', 'Peinture A', 'm2', 'brouillon'), w('pb', 'Peinture B', 'm2', 'validee')])?.id, 'pb')
const mortier = workMismatch(line('maconnerie_ext_m3'), catalogue[0])
ok('« Mortier » pour un volume de maçonnerie : alerte', mortier !== null && /ne ressemble pas/.test(mortier) && /maçonnerie/.test(mortier))
eq('maçonnerie de parpaings : pas d’alerte', workMismatch(line('maconnerie_ext_m3'), catalogue[1]), null)
eq('carrelage pour le sol : pas d’alerte', workMismatch(line('sol_interieur'), catalogue[2]), null)
ok('peinture pour du carrelage : alerte', workMismatch(line('sol_interieur'), catalogue[4]) !== null)
eq('ligne sans règle (emprise vs inconnu) : jamais d’exception', typeof workMismatch(line('emprise'), catalogue[7]), 'string')

// --- Catalogue de démonstration du plan (ouvrages sans recette ni prix) : suggestions sans double comptage
const demo = [
  w('go10', 'Maçonnerie des murs extérieurs', 'm3'), w('go11', 'Maçonnerie des cloisons et murs intérieurs', 'm2'), w('go12', 'Linteaux', 'm'),
  w('ct10', 'Toiture', 'm2'), w('me10', 'Porte intérieure', 'u'), w('me11', 'Fenêtre', 'u'), w('rv01', 'Pose de carrelage 60 × 60', 'm2'),
  w('rv10', 'Enduit des murs intérieurs', 'm2'), w('rv11', 'Enduit des façades', 'm2'), w('rv12', 'Plinthes', 'm'), w('pp01', 'Peinture acrylique, 2 couches', 'm2'), w('go01', 'Mortier', 'm3'),
]
const sug = suggestAll(takeoff.lines, demo)
const code = (k: string) => sug.get(k)?.id
eq('maçonnerie extérieure en volume → murs extérieurs', code('maconnerie_ext_m3'), 'go10')
eq('maçonnerie extérieure en surface : pas proposée en plus du volume (pas de double comptage)', code('maconnerie_ext_m2'), undefined)
eq('cloisons en surface → cloisons et murs intérieurs', code('maconnerie_int_m2'), 'go11')
eq('volume des murs intérieurs : aucun ouvrage m³ du bon côté, pas de suggestion', code('maconnerie_int_m3'), undefined)
eq('enduit intérieur → enduit des murs intérieurs', code('enduit_interieur'), 'rv10')
eq('enduit extérieur → enduit des façades', code('enduit_exterieur'), 'rv11')
eq('plinthes → plinthes', code('plinthes'), 'rv12')
eq('linteaux → linteaux', code('linteaux'), 'go12')
eq('emprise → toiture', code('emprise'), 'ct10')
eq('sol → carrelage', code('sol_interieur'), 'rv01')
eq('sol des pièces d’eau : jamais proposé en plus du sol', code('sol_pieces_eau'), undefined)
ok('« Mortier » n’est jamais suggéré', [...sug.values()].every((x) => x.id !== 'go01'))
ok('aucun ouvrage proposé pour deux lignes d’un même élément (mur) du plan', !(code('maconnerie_ext_m3') && code('maconnerie_ext_m2')))
ok('extérieur ≠ intérieur : enduit intérieur et enduit des façades ne se mélangent pas', code('enduit_interieur') !== code('enduit_exterieur'))
ok('alerte si on rattache une maçonnerie intérieure aux murs extérieurs', workMismatch(line('maconnerie_int_m2'), w('x', 'Maçonnerie des murs extérieurs', 'm2')) !== null)
ok('alerte si l’enduit extérieur est rattaché à l’enduit intérieur', workMismatch(line('enduit_exterieur'), demo[7]) !== null)

console.log(fails === 0 ? '\nTOUT EST OK' : `\n${fails} ÉCHEC(S)`)
process.exit(fails === 0 ? 0 : 1)