// Vérifie le niveau d'étage (pas de porte d'entrée sur façade), la détection du niveau par son nom et le garde-corps des terrasses en 3D.
import { generatePlanCandidates } from '../src/lib/planGenerator'
import { isUpperLevel, startingPlan } from '../src/lib/planStart'
import { buildModel3D, boxVolume } from '../src/lib/plan3d'
import { validatePlan } from '../src/lib/plan'

let fails = 0
function eq(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got), w = JSON.stringify(want)
  if (g === w) console.log(`OK   ${name}`)
  else { fails++; console.log(`FAIL ${name}\n     obtenu ${g}\n     attendu ${w}`) }
}
const ok = (name: string, c: boolean) => eq(name, c, true)

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const mk = (l: Array<[string, number, number]>) => l.map(([name, length, width], i) => ({ id: U(i + 1), name, length, width, height: 2.8 }))
const etage = mk([['Palier', 3, 2], ['Salon étage', 4.5, 3.5], ['Chambre 2', 3.5, 3.2], ['Chambre 3', 3.5, 3.2], ['Chambre 4', 3.5, 3.2], ['Salle de bain', 3, 2.2], ['WC', 1.5, 1.2], ['Terrasse', 3.5, 2.5]])
const rdc = mk([['Entrée', 2, 1.8], ['Séjour/Salon', 6, 4.5], ['Cuisine', 4, 3.5], ['Buanderie', 2.5, 2], ['Chambre parentale', 4.5, 3.8], ['Chambre d’amis', 3.5, 3.2], ['Salle de bain', 3, 2.2], ['WC', 1.5, 1.2]])

// --- Détection du niveau d'après son nom
const names: Array<[string, boolean]> = [['Rez-de-chaussée', false], ['RDC', false], ['Rez de chaussée', false], ['Sous-sol', false], ['Garage', false], ['1er étage', true], ['1er Etage', true], ['2eme Etage', true], ['2ème étage', true], ['R+1', true], ['Combles', true], ['Niveau 1', true], ['Mezzanine', true], ['Annexe', false]]
for (const [n, want] of names) eq(`niveau « ${n} » : étage = ${want}`, isUpperLevel(n), want)

// --- Étage : aucune porte d'entrée sur façade, accès par le palier
const up = generatePlanCandidates(etage, { upperLevel: true })
const valid = up.candidates.filter((c) => c.valid)
ok('étage : des variantes valides', valid.length >= 3)
ok('étage : aucune porte d’entrée', valid.every((c) => !c.doc.openings.some((o) => o.label === 'Porte d’entrée')))
ok('étage : l’escalier arrive dans le palier (pièce d’entrée du graphe)', valid.every((c) => c.doc.rooms.find((r) => r.id === c.entryRoomId)?.name === 'Palier'))
ok('étage : alerte « escalier non modélisé »', valid.every((c) => c.issues.some((i) => i.code === 'STAIRS_NOT_MODELED' && i.severity === 'info')))
ok('étage : toutes les pièces restent accessibles', valid.every((c) => c.issues.every((i) => i.code !== 'NO_ACCESS_PATH')) && valid.every((c) => c.doc.openings.filter((o) => o.kind === 'door').length >= c.doc.rooms.length - 1))
ok('étage : plans valides', valid.every((c) => validatePlan(c.doc).length === 0))
ok('étage : notes élevées conservées', valid[0].score >= 85)
// Rez-de-chaussée : inchangé, avec porte d'entrée
const ground = generatePlanCandidates(rdc).candidates.filter((c) => c.valid)
ok('rez-de-chaussée : une porte d’entrée sur une façade', ground.every((c) => c.doc.openings.some((o) => o.label === 'Porte d’entrée')))
ok('rez-de-chaussée : pas d’alerte d’escalier', ground.every((c) => c.issues.every((i) => i.code !== 'STAIRS_NOT_MODELED')))

// --- Plan de départ selon le niveau
const sUp = startingPlan(etage, { upper: true })
ok('plan de départ d’étage sans porte d’entrée', !sUp.doc.openings.some((o) => o.label === 'Porte d’entrée') && sUp.source === 'couloir')
ok('plan de départ de rez-de-chaussée avec porte d’entrée', startingPlan(rdc).doc.openings.some((o) => o.label === 'Porte d’entrée'))

// --- Terrasse en 3D : murs extérieurs abaissés au garde-corps, le reste inchangé
const doc = valid[0].doc
const m = buildModel3D(doc, { roof: false })
const walls = m.boxes.filter((b) => b.kind === 'wall-exterior' || b.kind === 'wall-interior')
ok('terrasse : des murs extérieurs de 1,10 m (garde-corps)', walls.some((b) => b.kind === 'wall-exterior' && b.sy === 1100 && b.cy === 550))
const terrace = doc.rooms.find((r) => r.name === 'Terrasse')!
const tx = terrace.points.map((p) => p[0]), ty = terrace.points.map((p) => p[1])
const lowBoxes = walls.filter((b) => b.sy === 1100 && b.cy === 550)
ok('terrasse : les murs bas sont tous contre la terrasse', lowBoxes.every((b) => b.cx >= Math.min(...tx) - 300 && b.cx <= Math.max(...tx) + 300 && b.cz >= Math.min(...ty) - 300 && b.cz <= Math.max(...ty) + 300))
ok('terrasse : les murs des autres pièces gardent la pleine hauteur', walls.filter((b) => !lowBoxes.includes(b)).every((b) => b.cy - b.sy / 2 >= 0 && b.cy + b.sy / 2 <= m.height))
const houseNoTerrace = generatePlanCandidates(rdc).candidates.find((c) => c.valid)!.doc
ok('sans terrasse : aucun mur abaissé', buildModel3D(houseNoTerrace, { roof: false }).boxes.every((b) => !(b.sy === 1100 && b.cy === 550 && b.kind.startsWith('wall'))))
ok('volume des murs fini et positif', walls.every((b) => boxVolume(b) > 0))

console.log(fails === 0 ? '\nTOUT EST OK' : `\n${fails} ÉCHEC(S)`)
process.exit(fails === 0 ? 0 : 1)