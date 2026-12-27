// Vérifie le plan schématique d'un niveau (lib/floorplan.ts) : rangement sans chevauchement, ouvertures, texte SVG.
import { layoutRooms, planToSvg, summarizeOpenings, escapeXml, fitText, scaleBarLength, ROOM_GAP, type PlanRoomInput } from '../src/lib/floorplan'

let fails = 0
function eq(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got)
  const w = JSON.stringify(want)
  if (g === w) console.log(`OK   ${name}`)
  else { fails++; console.log(`FAIL ${name}\n     obtenu ${g}\n     attendu ${w}`) }
}
const ok = (name: string, cond: boolean) => eq(name, cond, true)

const room = (id: string, name: string, length: number, width: number, openings: PlanRoomInput['openings'] = []): PlanRoomInput => ({ id, name, length, width, openings })

// --- Rangement ---
const empty = layoutRooms([])
eq('aucune pièce : plan vide', [empty.rooms.length, empty.width, empty.height], [0, 0, 0])

const one = layoutRooms([room('a', 'Chambre 1', 4, 3.5)])
eq('une pièce : à l’origine, à ses dimensions', [one.rooms[0].x, one.rooms[0].y, one.rooms[0].w, one.rooms[0].h, one.width, one.height], [0, 0, 4, 3.5, 4, 3.5])

const set = [room('a', 'Séjour', 6.4, 4.8), room('b', 'Chambre 1', 4, 3.5), room('c', 'Chambre 2', 3.6, 3.5), room('d', 'Cuisine', 3.2, 3), room('e', 'Salle d’eau', 2.4, 2), room('f', 'Dégagement', 5, 1.2)]
const layout = layoutRooms(set)
eq('toutes les pièces valides sont placées, dans l’ordre', layout.rooms.map((r) => r.id), ['a', 'b', 'c', 'd', 'e', 'f'])
eq('aucune pièce écartée', layout.skipped, [])
let overlap = false
for (let i = 0; i < layout.rooms.length; i++) {
  for (let j = i + 1; j < layout.rooms.length; j++) {
    const p = layout.rooms[i], q = layout.rooms[j]
    if (p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h) overlap = true
  }
}
ok('aucun chevauchement', !overlap)
ok('toutes les pièces tiennent dans le dessin', layout.rooms.every((r) => r.x >= 0 && r.y >= 0 && r.x + r.w <= layout.width + 1e-9 && r.y + r.h <= layout.height + 1e-9))
ok('chaque pièce garde exactement ses dimensions saisies', layout.rooms.every((r, i) => r.w === set[i].length && r.h === set[i].width))
ok('l’écart entre deux pièces d’une même ligne est respecté', layout.rooms[1].y === 0 && Math.abs(layout.rooms[1].x - (layout.rooms[0].x + layout.rooms[0].w) - ROOM_GAP) < 1e-9)
ok('le plan est plus large que haut sans être démesuré', layout.width / layout.height > 0.7 && layout.width / layout.height < 4)
ok('les surfaces du plan = les surfaces saisies', Math.abs(layout.rooms.reduce((s, r) => s + r.w * r.h, 0) - set.reduce((s, r) => s + r.length * r.width, 0)) < 1e-6)

const wide = layoutRooms([room('a', 'Hangar', 30, 5), room('b', 'Annexe', 2, 2)])
ok('une pièce plus large que la largeur visée reste entière et sur sa ligne', wide.rooms[0].w === 30 && wide.rooms[0].x === 0)

const bad = layoutRooms([room('a', 'Valide', 3, 3), room('b', 'Sans largeur', 4, 0), room('c', 'NaN', Number.NaN, 2), room('d', 'Négative', -1, 2)])
eq('les pièces aux dimensions invalides sont écartées et signalées', [bad.rooms.map((r) => r.id), bad.skipped], [['a'], ['Sans largeur', 'NaN', 'Négative']])
eq('le rangement est déterministe', layoutRooms(set), layoutRooms(set))

// --- Ouvertures ---
eq('ouvertures : portes et fenêtres comptées', summarizeOpenings([{ label: 'Porte', quantity: 1 }, { label: 'Fenêtre', quantity: 2 }]), '1 porte, 2 fenêtres')
eq('ouvertures : accents et casse ignorés', summarizeOpenings([{ label: 'PORTE-FENETRE', quantity: 1 }, { label: 'Fenêtre haute', quantity: 1 }]), '1 porte, 1 fenêtre')
eq('ouvertures : baie vitrée comptée comme fenêtre, le reste en autre', summarizeOpenings([{ label: 'Baie vitrée', quantity: 1 }, { label: 'Trappe', quantity: 2 }]), '1 fenêtre, 2 autres ouvertures')
eq('ouvertures : quantité nulle ou invalide ignorée', summarizeOpenings([{ label: 'Porte', quantity: 0 }, { label: 'Porte', quantity: Number.NaN }]), '')
eq('ouvertures : aucune', summarizeOpenings([]), '')

// --- SVG ---
const svg = planToSvg(layout, 'Plan du Rez-de-chaussée')
ok('le SVG est autonome (xmlns, viewBox, titre accessible)', svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="') && svg.includes('<title id="plan-title">Plan du Rez-de-chaussée</title>') && svg.endsWith('</svg>'))
ok('une pièce par rectangle plus le fond', (svg.match(/<rect /g) ?? []).length === layout.rooms.length + 1)
ok('le nom et les dimensions de la pièce figurent dans le SVG', svg.includes('Chambre 1') && svg.includes('4 × 3,5 m') && svg.includes('14 m²'))
ok('aucune variable CSS (un fichier exporté ne les connaît pas)', !svg.includes('var('))
ok('avertissement « position non réelle » présent', svg.includes('position des pièces non réelle'))

const evil = planToSvg(layoutRooms([room('x', '<script>alert("x")</script> & Cie', 5, 4, [{ label: 'Porte', quantity: 1 }])]), 'Plan "<b>"')
ok('le texte saisi est échappé (pas de balise injectée)', !evil.includes('<script>') && !evil.includes('<b>') && evil.includes('&lt;script&gt;'))
eq('escapeXml', escapeXml(`<a href="x">&'</a>`), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;')

const tiny = planToSvg(layoutRooms([room('t', 'Placard sous escalier très long nom', 0.8, 0.6)]), 'Plan')
ok('un nom trop long pour une petite pièce est coupé avec « … »', tiny.includes('…'))
const f = fitText('Salle de bains principale', 2, 0.3, 0.1)
ok('fitText réduit puis coupe', f.size >= 0.1 && f.size <= 0.3 && f.text.length <= 'Salle de bains principale'.length)
eq('barre d’échelle', [scaleBarLength(3), scaleBarLength(7), scaleBarLength(16), scaleBarLength(100), scaleBarLength(0.5)], [1, 2, 5, 20, 1])
ok('plan vide : SVG valide sans pièce', planToSvg(empty, 'Vide').startsWith('<svg') && !planToSvg(empty, 'Vide').includes('NaN'))
ok('aucun NaN ni Infinity dans le SVG', !svg.includes('NaN') && !svg.includes('Infinity') && !tiny.includes('NaN'))

console.log(fails === 0 ? '\nTOUT EST OK' : `\n${fails} ÉCHEC(S)`)
process.exit(fails === 0 ? 0 : 1)