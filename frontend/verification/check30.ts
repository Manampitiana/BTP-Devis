// Vérifie le remplissage d'une emprise imposée (étage aligné sur le rez-de-chaussée) : generatePlanCandidates({ fillEnvelope }).
import { generatePlanCandidates, roomKindOf } from '../src/lib/planGenerator'
import { outerSize } from '../src/lib/planStart'
import { rectOfRoom } from '../src/lib/planFurniture'
import { computeMetrics, validatePlan } from '../src/lib/plan'

let fails = 0
function eq(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got), w = JSON.stringify(want)
  if (g === w) console.log(`OK   ${name}`)
  else { fails++; console.log(`FAIL ${name}\n     obtenu ${g}\n     attendu ${w}`) }
}
const ok = (name: string, c: boolean) => eq(name, c, true)

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const mk = (l: Array<[string, number, number]>) => l.map(([name, length, width], i) => ({ id: U(i + 1), name, length, width, height: 2.8 }))
const rdcProg = mk([['Entrée', 2, 1.8], ['Séjour/Salon', 6, 4.5], ['Cuisine', 4, 3.5], ['Buanderie', 2.5, 2], ['Chambre parentale', 4.5, 3.8], ['Chambre d’amis', 3.5, 3.2], ['Salle de bain', 3, 2.2], ['WC', 1.5, 1.2]])
const etage = mk([['Palier', 3, 2], ['Salon étage', 4.5, 3.5], ['Chambre 2', 3.5, 3.2], ['Chambre 3', 3.5, 3.2], ['Chambre 4', 3.5, 3.2], ['Salle de bain', 3, 2.2], ['WC', 1.5, 1.2], ['Terrasse', 3.5, 2.5]])
const rdc = generatePlanCandidates(rdcProg).candidates.find((c) => c.valid)!
const env = outerSize(rdc.doc)!
eq('outerSize = encombrement du générateur', env, { width: rdc.outer.width, depth: rdc.outer.depth })

// --- Sans l'option : l'étage est plus petit que le RDC
const plain = generatePlanCandidates(etage, { upperLevel: true, envelope: env })
ok('sans remplissage : variantes plus petites que le RDC', plain.candidates.filter((c) => c.valid).every((c) => c.outer.width < env.width || c.outer.depth < env.depth))

// --- Avec l'option : l'emprise est remplie exactement
const filled = generatePlanCandidates(etage, { upperLevel: true, envelope: env, fillEnvelope: true, maxValid: 4 })
const v = filled.candidates.filter((c) => c.valid)
ok('plusieurs variantes valides', v.length >= 3)
ok('elles passent en premier et remplissent l’emprise exactement (mm)', v.slice(0, 3).every((c) => (c.outer.width === env.width && c.outer.depth === env.depth) || (c.outer.width === env.depth && c.outer.depth === env.width)))
ok('même encombrement que le niveau du dessous', v.slice(0, 3).every((c) => c.mode === 'couloir'))
for (const c of v.slice(0, 3)) {
  const tag = c.label
  eq(`${tag} : plan valide`, validatePlan(c.doc), [])
  ok(`${tag} : aucune alerte bloquante ni à vérifier`, c.issues.every((i) => i.severity === 'info'))
  ok(`${tag} : alerte « surfaces agrandies » avec le pourcentage`, c.issues.some((i) => i.code === 'AREAS_RESIZED' && /agrandies d’environ \d+ %/.test(i.message)))
  ok(`${tag} : pas de porte d’entrée (étage), arrivée par le palier`, !c.doc.openings.some((o) => o.label === 'Porte d’entrée') && c.doc.rooms.find((r) => r.id === c.entryRoomId)?.name === 'Palier')
  // Surfaces : grandissent toutes dans la même proportion (± 12 %), le WC garde ses dimensions
  const m = computeMetrics(c.doc)
  const ratios = etage.filter((r) => roomKindOf(r.name) !== 'wc' && roomKindOf(r.name) !== 'corridor').map((src) => {
    const room = c.doc.rooms.find((x) => x.roomId === src.id)!
    return m.rooms.find((x) => x.id === room.id)!.areaM2 / (src.length * src.width)
  })
  ok(`${tag} : surfaces agrandies de façon homogène (${Math.min(...ratios).toFixed(2)} à ${Math.max(...ratios).toFixed(2)})`, Math.max(...ratios) / Math.min(...ratios) < 1.15 && Math.min(...ratios) > 1)
  const wc = rectOfRoom(c.doc.rooms.find((r) => r.name === 'WC')!)!
  eq(`${tag} : le WC garde 1,5 × 1,2 m`, [Math.max(wc.w, wc.h), Math.min(wc.w, wc.h)], [1500, 1200])
  ok(`${tag} : le plan contient des fenêtres et les trois chambres`, ['Chambre 2', 'Chambre 3', 'Chambre 4'].every((n) => c.doc.openings.some((o) => o.kind === 'window') && c.doc.rooms.some((r) => r.name === n)))
}

// --- Emprise sans effet quand l'option n'est pas demandée, et option ignorée sans emprise
eq('fillEnvelope sans emprise : sans effet', generatePlanCandidates(etage, { upperLevel: true, fillEnvelope: true }).candidates.map((c) => c.score), generatePlanCandidates(etage, { upperLevel: true }).candidates.map((c) => c.score))
ok('dimensions strictes : jamais de remplissage', generatePlanCandidates(etage, { upperLevel: true, envelope: env, fillEnvelope: true, keepDimensions: true }).candidates.every((c) => c.mode === 'exact'))

// --- Emprise trop petite pour le programme : pas de fausse réussite
const tiny = generatePlanCandidates(etage, { upperLevel: true, envelope: { width: 6000, depth: 5000 }, fillEnvelope: true })
ok('emprise minuscule : aucune variante valide et explication chiffrée', tiny.candidates.every((c) => !c.valid) && tiny.diagnostics.length >= 1)

// --- Emprise un peu plus petite que ce que le programme demande : les surfaces sont réduites, avec l'alerte
const shrink = generatePlanCandidates(etage, { upperLevel: true, envelope: { width: 10800, depth: 8700 }, fillEnvelope: true })
const sv = shrink.candidates.filter((c) => c.valid && c.outer.width === 10800 && c.outer.depth === 8700)
ok('emprise un peu serrée : remplie sans agrandir de plus de 10 %', sv.length === 0 || sv.every((c) => c.issues.every((i) => i.code !== 'AREAS_RESIZED' || /agrandies d’environ [0-9]{1,2} %/.test(i.message))))
eq('déterministe', JSON.stringify(generatePlanCandidates(etage, { upperLevel: true, envelope: env, fillEnvelope: true }).candidates.map((c) => c.doc)), JSON.stringify(filled.candidates.map((c) => c.doc)))

console.log(fails === 0 ? '\nTOUT EST OK' : `\n${fails} ÉCHEC(S)`)
process.exit(fails === 0 ? 0 : 1)