// Vérifie dimensions strictes, mobilier indicatif et dessin 2D à l'échelle (planFurniture.ts, planDrawing.ts).
import { generatePlanCandidates, swingBox } from '../src/lib/planGenerator'
import { buildFurniture, rectOfRoom } from '../src/lib/planFurniture'
import { buildPlanDrawing, esc, PAPER_MM, printablePage, SCALES } from '../src/lib/planDrawing'
import { autoPlanFromRooms } from '../src/lib/plan'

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

// --- Dimensions strictes
const strict = generatePlanCandidates(house, { keepDimensions: true })
ok('dimensions strictes : variantes exactes seulement', strict.candidates.length > 0 && strict.candidates.every((c) => c.mode === 'exact'))
for (const c of strict.candidates) {
  const dims = c.doc.rooms.map((r) => { const q = rectOfRoom(r)!; return [Math.max(q.w, q.h), Math.min(q.w, q.h)] })
  const want = house.map((r) => [Math.round(Math.max(r.length, r.width) * 1000), Math.round(Math.min(r.length, r.width) * 1000)])
  eq(`${c.label} : chaque pièce a exactement les dimensions saisies`, dims, want)
  ok(`${c.label} : aucune alerte « dimensions ajustées »`, c.issues.every((i) => i.code !== 'DIMENSIONS_ADJUSTED'))
}

// --- Mobilier indicatif
const best = strict.candidates.find((c) => c.valid)!
const furn = buildFurniture(best.doc)
ok('du mobilier est proposé', furn.length >= 6)
ok('chaque chambre a un lit', best.doc.rooms.filter((r) => /Chambre/.test(r.name)).every((r) => furn.some((f) => f.roomId === r.id && f.kind.startsWith('bed'))))
ok('le WC a une cuvette', furn.some((f) => f.kind === 'wc' && best.doc.rooms.find((r) => r.id === f.roomId)?.name === 'WC'))
ok('la cuisine a un plan de travail', furn.some((f) => f.kind === 'counter'))
const inside = furn.every((f) => { const r = rectOfRoom(best.doc.rooms.find((x) => x.id === f.roomId)!)!; return f.x >= r.x && f.y >= r.y && f.x + f.w <= r.x + r.w && f.y + f.h <= r.y + r.h })
ok('tout meuble est dans sa pièce', inside)
let overlap = false
furn.forEach((a, i) => furn.slice(i + 1).forEach((b) => { if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) overlap = true }))
ok('aucun meuble ne chevauche un autre', !overlap)
const walls = new Map(best.doc.walls.map((w) => [w.id, w]))
const swings = best.doc.openings.filter((o) => o.kind !== 'window').map((o) => swingBox(walls.get(o.wallId)!, o))
ok('aucun meuble dans le balayage d’une porte', furn.every((f) => !swings.some((s) => f.x < s.x1 && s.x0 < f.x + f.w && f.y < s.y1 && s.y0 < f.y + f.h)))
// Une armoire ne masque jamais une fenêtre (vérifié sur toutes les variantes, y compris à couloir central)
{
  const all = generatePlanCandidates(house).candidates.filter((c) => c.valid)
  let masked = 0, wardrobes = 0
  for (const c of all) {
    const wmap = new Map(c.doc.walls.map((w) => [w.id, w]))
    for (const f of buildFurniture(c.doc).filter((x) => x.kind === 'wardrobe')) {
      wardrobes++
      for (const o of c.doc.openings.filter((x) => x.kind === 'window')) {
        const w = wmap.get(o.wallId)!
        const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1])
        const ux = (w.b[0] - w.a[0]) / len, uy = (w.b[1] - w.a[1]) / len
        const xs = [w.a[0] + ux * o.offset, w.a[0] + ux * (o.offset + o.width)], ys = [w.a[1] + uy * o.offset, w.a[1] + uy * (o.offset + o.width)]
        const near = 450 // l'armoire adossée au mur de la fenêtre, ou à moins de 450 mm devant
        if (f.x < Math.max(...xs) + near && Math.min(...xs) - near < f.x + f.w && f.y < Math.max(...ys) + near && Math.min(...ys) - near < f.y + f.h) masked++
      }
    }
  }
  ok(`aucune armoire devant une fenêtre (${wardrobes} armoires testées)`, wardrobes > 0 && masked === 0)
}
eq('mobilier déterministe', buildFurniture(best.doc), furn)
eq('plan vide : pas de mobilier', buildFurniture({ walls: [], openings: [], rooms: [] }), [])

// --- Dessin à l'échelle
for (const paper of ['A3', 'A4'] as const) {
  const d = buildPlanDrawing(best.doc, { title: 'Villa Test', level: 'RDC', date: '18/12/2026', paper })
  const P = PAPER_MM[paper]
  ok(`${paper} : échelle normalisée`, (SCALES as readonly number[]).includes(d.scale))
  ok(`${paper} : le bâtiment tient dans la feuille à cette échelle`, d.outer.width / d.scale < P.w - 16 && d.outer.depth / d.scale < P.h - 16 - 30)
  ok(`${paper} : échelle suivante trop grande (celle-ci est la plus grande qui tient)`, (() => { const i = (SCALES as readonly number[]).indexOf(d.scale); return i === 0 || d.outer.width / SCALES[i - 1] > P.w - 16 - 38 || d.outer.depth / SCALES[i - 1] > P.h - 16 - 30 - 38 })())
  ok(`${paper} : pas de NaN, undefined ni Infinity`, !/NaN|undefined|Infinity/.test(d.svg))
  ok(`${paper} : groupes équilibrés`, (d.svg.match(/<g[ >]/g) ?? []).length === (d.svg.match(/<\/g>/g) ?? []).length)
  ok(`${paper} : surface habitable = métré`, Math.abs(d.habitableM2 - 62.6) < 0.01)
  ok(`${paper} : cartouche avec échelle et statut`, d.svg.includes(`Échelle 1:${d.scale}`) && d.svg.includes('BROUILLON'))
  ok(`${paper} : cotes hors tout`, d.svg.includes('9,90') && d.svg.includes('8,90'))
}
const noFurn = buildPlanDrawing(best.doc, { title: 'X', level: 'RDC', date: 'd', furniture: false })
const withFurn = buildPlanDrawing(best.doc, { title: 'X', level: 'RDC', date: 'd', furniture: true })
ok('mobilier désactivable', noFurn.svg.length < withFurn.svg.length)

// --- Sécurité : les noms saisis sont échappés (SVG et page d'impression)
const evil = { ...best.doc, rooms: best.doc.rooms.map((r, i) => (i === 0 ? { ...r, name: '<script>alert(1)</script>"&' } : r)) }
const ev = buildPlanDrawing(evil, { title: '<img src=x onerror=alert(1)>', level: '"><b>', date: 'd' })
ok('noms échappés dans le SVG', !/<script|<img|<b>/.test(ev.svg) && ev.svg.includes('&lt;script&gt;'))
ok('page d’impression : titre échappé', !/<img src=x/.test(printablePage(ev, '<img src=x onerror=alert(1)>')))
eq('esc', esc('<a href="x">&</a>'), '&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;')

// --- Cas limites
const empty = buildPlanDrawing({ walls: [], openings: [], rooms: [] }, { title: 'Vide', level: 'RDC', date: 'd' })
ok('plan vide : feuille avec cartouche, sans erreur', empty.svg.includes('Vide') && !/NaN/.test(empty.svg))
const auto = autoPlanFromRooms(house.map((r) => ({ id: r.id, name: r.name, length: r.length, width: r.width, height: r.height })), 'compact').doc
ok('plan de départ compact : dessin sans NaN', !/NaN|undefined/.test(buildPlanDrawing(auto, { title: 'X', level: 'RDC', date: 'd' }).svg))
const big = buildPlanDrawing(best.doc, { title: 'X', level: 'RDC', date: 'd', paper: 'A4' })
ok('A4 : échelle plus petite ou égale à A3', big.scale >= buildPlanDrawing(best.doc, { title: 'X', level: 'RDC', date: 'd', paper: 'A3' }).scale)

console.log(fails === 0 ? '\nTOUT EST OK' : `\n${fails} ÉCHEC(S)`)
process.exit(fails === 0 ? 0 : 1)