// Vérifie la logique de l'éditeur de plan (lib/planEditor.ts) : actions, historique, glissements, aimantation, ouvertures.
import { autoPlanFromRooms, computeMetrics, validatePlan, type PlanDocument, type Pt } from '../src/lib/plan'
import { constrainOrtho, editorReducer, formatLength, initialState, isDirty, moveVertex, nearestWall, nextId, placeOpening, planBounds, projectOnWall, slideOpening, snapPoint, snapToGrid, translateElement, withWallLength, type EditorAction, type EditorState } from '../src/lib/planEditor'

let fails = 0
function eq(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got)
  const w = JSON.stringify(want)
  if (g === w) console.log(`OK   ${name}`)
  else { fails++; console.log(`FAIL ${name}\n     obtenu ${g}\n     attendu ${w}`) }
}
const ok = (name: string, cond: boolean) => eq(name, cond, true)
const run = (s: EditorState, ...actions: EditorAction[]): EditorState => actions.reduce(editorReducer, s)
const empty: PlanDocument = { walls: [], openings: [], rooms: [] }

// --- Murs ---
let s = initialState(empty)
eq('plan vide : propre, rien à annuler', [isDirty(s), s.past.length, s.future.length], [false, 0, 0])
s = run(s, { type: 'addWall', a: [0, 0], b: [4000, 0], kind: 'exterior' })
eq('mur ajouté, sélectionné, épaisseur selon le type', [s.doc.walls.length, s.selection, s.doc.walls[0].thickness], [1, { kind: 'wall', id: 'w1' }, 200])
s = run(s, { type: 'addWall', a: [4000, 0], b: [4000, 3500] })
eq('murs intérieurs : 100 mm, identifiants suivants', [s.doc.walls[1].id, s.doc.walls[1].thickness, s.doc.walls[1].kind], ['w2', 100, 'interior'])
const tooShort = run(s, { type: 'addWall', a: [0, 0], b: [50, 0] })
eq('mur trop court refusé, plan inchangé, raison donnée', [tooShort.doc === s.doc, tooShort.notice], [true, 'Mur trop court (100 mm au moins).'])
ok('plan modifié', isDirty(s))

// --- Historique ---
s = run(s, { type: 'undo' })
eq('annuler retire le dernier mur', s.doc.walls.map((w) => w.id), ['w1'])
ok('la sélection d’un élément disparu est abandonnée', s.selection === null)
s = run(s, { type: 'redo' })
eq('rétablir le remet', s.doc.walls.map((w) => w.id), ['w1', 'w2'])
s = run(s, { type: 'undo' }, { type: 'addWall', a: [0, 0], b: [0, 3500] })
eq('une nouvelle action vide « rétablir »', s.future.length, 0)
eq('annuler sans historique ne fait rien', run(initialState(empty), { type: 'undo' }).doc, empty)
let many = initialState(empty)
for (let i = 0; i < 130; i++) many = run(many, { type: 'addWall', a: [i * 200, 0], b: [i * 200, 1000] })
eq('historique borné à 100 entrées', many.past.length, 100)

// --- Glissement : une seule entrée d'historique ---
let d = run(initialState(autoPlanFromRooms([{ id: 'a', name: 'A', length: 4, width: 3, height: 2.8 }]).doc))
const before = d.past.length
d = run(d, { type: 'dragStart' })
for (let i = 1; i <= 20; i++) d = run(d, { type: 'dragMove', doc: translateElement(d.dragBase!, { kind: 'wall', id: 'w1' }, i * 10, 0) })
eq('pendant le glissement le plan bouge en direct, sans historique', [d.doc.walls[0].a[0], d.past.length], [-100 + 200, before])
d = run(d, { type: 'dragEnd' })
eq('fin de glissement : une seule entrée', [d.past.length, d.dragBase], [before + 1, null])
d = run(d, { type: 'undo' })
eq('annuler un glissement ramène à la position de départ', d.doc.walls[0].a[0], -100)
const noMove = run(run(d, { type: 'dragStart' }), { type: 'dragEnd' })
eq('glissement sans déplacement : pas d’entrée', noMove.past.length, d.past.length)
eq('dragMove sans dragStart est ignoré', run(d, { type: 'dragMove', doc: empty }).doc === d.doc, true)

// --- Suppression en cascade ---
let c = initialState(autoPlanFromRooms([{ id: 'a', name: 'A', length: 4, width: 3, height: 2.8 }]).doc)
c = run(c, { type: 'addOpening', wallId: 'w1', center: 2000, kind: 'door' }, { type: 'addOpening', wallId: 'w2', center: 1500, kind: 'window' })
eq('deux ouvertures posées', c.doc.openings.map((o) => [o.id, o.wallId, o.kind]), [['o1', 'w1', 'door'], ['o2', 'w2', 'window']])
c = run(c, { type: 'delete', selection: { kind: 'wall', id: 'w1' } })
eq('supprimer un mur supprime ses ouvertures', [c.doc.walls.some((w) => w.id === 'w1'), c.doc.openings.map((o) => o.id)], [false, ['o2']])
c = run(c, { type: 'delete', selection: { kind: 'room', id: 'r1' } })
eq('supprimer une pièce', c.doc.rooms.length, 0)
eq('supprimer sans sélection ne fait rien', run(c, { type: 'delete', selection: null }) === c, true)

// --- Ouvertures ---
const base = autoPlanFromRooms([{ id: 'a', name: 'A', length: 4, width: 3, height: 2.8 }]).doc
const wall = base.walls[0]
const door = placeOpening(base, wall, 2000, 'door') as { opening: { offset: number; width: number } }
eq('porte centrée sur le point cliqué', [door.opening.offset, door.opening.width], [1550, 900])
const edge = placeOpening(base, wall, 10, 'door') as { opening: { offset: number } }
eq('porte près de l’extrémité : ramenée dans le mur', edge.opening.offset, 0)
const withDoor = { ...base, openings: [{ id: 'o1', wallId: wall.id, offset: 1550, width: 900, height: 2100, sill: 0, kind: 'door' as const }] }
ok('ouverture sur une autre : refusée avec la raison', 'error' in placeOpening(withDoor, wall, 2000, 'window'))
ok('ouverture voisine sans chevauchement : acceptée', 'opening' in placeOpening(withDoor, wall, 3300, 'window'))
const tiny = { ...base, walls: [{ ...wall, b: [wall.a[0] + 500, wall.a[1]] as Pt }] }
ok('mur trop court pour la porte : refusé', 'error' in placeOpening(tiny, tiny.walls[0], 250, 'door'))
eq('glisser une ouverture vers le bord', slideOpening(withDoor, 'o1', 99999)!.openings[0].offset, Math.floor(4200 - 900))
eq('glisser une ouverture sur une autre est refusé', slideOpening({ ...withDoor, openings: [...withDoor.openings, { id: 'o2', wallId: wall.id, offset: 3000, width: 900, height: 1200, sill: 900, kind: 'window' }] }, 'o1', 3300), null)
eq('glisser une ouverture inconnue', slideOpening(withDoor, 'zz', 100), null)

// --- Pièces ---
let r = initialState(empty)
r = run(r, { type: 'addRoom', points: [[0, 0], [4000, 0], [4000, 3500], [0, 3500]], roomId: 'abc' })
eq('pièce ajoutée avec un nom par défaut, la hauteur par défaut et son lien', [r.doc.rooms[0].name, r.doc.rooms[0].height, r.doc.rooms[0].roomId], ['Pièce 1', 2800, 'abc'])
r = run(r, { type: 'updateRoom', id: 'r1', patch: { name: 'Salon', height: 3000 } })
eq('renommer et changer la hauteur', [r.doc.rooms[0].name, r.doc.rooms[0].height, r.doc.rooms[0].roomId], ['Salon', 3000, 'abc'])
r = run(r, { type: 'updateRoom', id: 'r1', patch: { roomId: undefined } })
ok('retirer le lien avec la pièce du projet', !('roomId' in r.doc.rooms[0]))
r = run(r, { type: 'updateRoom', id: 'r1', patch: { points: moveVertex(r.doc, { kind: 'room', id: 'r1' }, 2, [5000, 3500]).rooms[0].points } })
eq('déplacer un sommet de pièce', r.doc.rooms[0].points[2], [5000, 3500])
ok('un polygone déformé en papillon est signalé par la validation', (() => { const bad = moveVertex(r.doc, { kind: 'room', id: 'r1' }, 2, [0, 0]); return validatePlan(bad).some((e) => e.includes('polygone invalide')) })())

// --- Murs : propriétés, longueur saisie ---
const w = base.walls[0]
const longer = withWallLength(w, 5000)
eq('longueur saisie : a fixe, b déplacé le long du mur', [longer[0] - w.a[0], longer[1] - w.a[1]], [5000, 0])
ok('l’épaisseur se modifie', run(initialState(base), { type: 'updateWall', id: 'w1', patch: { thickness: 150 } }).doc.walls[0].thickness === 150)
ok('le type de mur se modifie', run(initialState(base), { type: 'updateWall', id: 'w1', patch: { kind: 'interior' } }).doc.walls[0].kind === 'interior')

// --- Outils d'interface ---
eq('aimantation à la grille', snapToGrid([149, 251], 100), [100, 300])
const doc = autoPlanFromRooms([{ id: 'a', name: 'A', length: 4, width: 3, height: 2.8 }]).doc
eq('aimantation à une extrémité de mur voisine', snapPoint([-90, -110], doc, 100, 150), { point: [-100, -100], snapped: 'point' })
eq('hors rayon : retour à la grille', snapPoint([2030, 1980], doc, 100, 50).snapped, 'grid')
eq('orthogonal : horizontal', constrainOrtho([0, 0], [900, 200]), [900, 0])
eq('orthogonal : vertical', constrainOrtho([0, 0], [200, -900]), [0, -900])
const proj = projectOnWall([1000, 80], { id: 'x', a: [0, 0], b: [4000, 0], thickness: 200, kind: 'interior' })
eq('projection sur un mur', [proj.along, proj.distance], [1000, 80])
ok('mur le plus proche trouvé', nearestWall([2000, -90], doc, 200)?.wall.id === 'w1')
eq('aucun mur à portée', nearestWall([2000, 1500], doc, 200), null)
eq('identifiant libre le plus petit', nextId('w', ['w1', 'w3']), 'w2')
eq('cotation en mètres', formatLength(4200), '4,20 m')
eq('boîte englobante', planBounds(doc), { minX: -100, minY: -100, maxX: 4100, maxY: 3100 })
eq('boîte englobante d’un plan vide', planBounds(empty), null)

// --- Enregistrement ---
let sv = initialState(empty)
sv = run(sv, { type: 'addWall', a: [0, 0], b: [4000, 0] })
ok('modifié avant enregistrement', isDirty(sv))
sv = run(sv, { type: 'markSaved', doc: sv.doc })
ok('propre après enregistrement', !isDirty(sv))
ok('annuler après enregistrement : de nouveau modifié', isDirty(run(sv, { type: 'undo' })))
eq('charger un plan réinitialise tout', run(sv, { type: 'load', doc: base }).past.length, 0)

// --- Bout en bout : on dessine une pièce à la main, le plan est valide et le métré juste ---
let e = initialState(empty)
for (const [a, b] of [[[-100, -100], [4100, -100]], [[4100, -100], [4100, 3600]], [[4100, 3600], [-100, 3600]], [[-100, 3600], [-100, -100]]] as Array<[Pt, Pt]>) e = run(e, { type: 'addWall', a, b, kind: 'exterior' })
e = run(e, { type: 'addRoom', points: [[0, 0], [4000, 0], [4000, 3500], [0, 3500]], name: 'Chambre' })
e = run(e, { type: 'addOpening', wallId: 'w3', center: 1450, kind: 'door' })
eq('plan dessiné à la main : valide', validatePlan(e.doc), [])
const m = computeMetrics(e.doc).rooms[0]
eq('plan dessiné à la main : 14 m², murs nets 42 − 1,89 = 40,11 m²', [m.areaM2, m.openingsM2, m.wallNetM2, m.openEdges], [14, 1.89, 40.11, 0])

console.log(fails === 0 ? '\nTOUT EST OK' : `\n${fails} ÉCHEC(S)`)
process.exit(fails === 0 ? 0 : 1)