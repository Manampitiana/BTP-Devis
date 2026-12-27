import { useCallback, useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { Button } from '../../components/ui'
import type { PlanDocument } from '../../lib/plan'
import { buildHouse3D, buildModel3D, type HouseLevel, type Model3D, type Roof3 } from '../../lib/plan3d'
import type { FurnitureKind } from '../../lib/planFurniture'

type Preset = 'maquette' | 'dessus' | 'exterieur'

const PRESETS: Array<{ id: Preset; label: string }> = [
  { id: 'maquette', label: 'Maquette' },
  { id: 'dessus', label: 'Dessus' },
  { id: 'exterieur', label: 'Extérieur' },
]

const FURNITURE_COLOR: Record<FurnitureKind, number> = {
  bed: 0xb7c4d6, 'bed-single': 0xb7c4d6, wardrobe: 0x9b7653, sofa: 0x7d8da3, table: 0xb08d63, counter: 0xcfd3d8,
  bath: 0xf2f4f6, shower: 0xdfe6ec, basin: 0xf2f4f6, wc: 0xf2f4f6, desk: 0xb08d63,
}

/** Toit à deux pentes : deux pans et deux pignons (la face du dessous n'est pas dessinée). Coordonnées du plan : x, y devient (x, z, y) de la scène. */
function gableGeometry(r: Roof3): THREE.BufferGeometry {
  const { minX: x0, maxX: x1, minY: y0, maxY: y1, baseZ: z0, rise } = r
  const pos: number[] = []
  const P = (x: number, y: number, z: number): [number, number, number] => [x, z, y]
  const tri = (a: [number, number, number], b: [number, number, number], c: [number, number, number]) => pos.push(...a, ...b, ...c)
  const A = P(x0, y0, z0), B = P(x1, y0, z0), C = P(x1, y1, z0), D = P(x0, y1, z0)
  if (r.ridge === 'x') {
    const ym = (y0 + y1) / 2
    const R1 = P(x0, ym, z0 + rise), R2 = P(x1, ym, z0 + rise)
    tri(A, B, R2); tri(A, R2, R1) // pan nord
    tri(D, C, R2); tri(D, R2, R1) // pan sud
    tri(A, D, R1); tri(B, C, R2) // pignons
  } else {
    const xm = (x0 + x1) / 2
    const R1 = P(xm, y0, z0 + rise), R2 = P(xm, y1, z0 + rise)
    tri(A, D, R2); tri(A, R2, R1) // pan ouest
    tri(B, C, R2); tri(B, R2, R1) // pan est
    tri(A, B, R1); tri(D, C, R2) // pignons
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  return g
}

/** Construit les objets WebGL d'un modèle. Renvoie le groupe (en mètres) et de quoi libérer la mémoire GPU. */
function buildScene(model: Model3D): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group()
  group.scale.setScalar(0.001) // le modèle est en mm, la scène en mètres
  const disposables: Array<{ dispose: () => void }> = []
  const own = <T extends { dispose: () => void }>(o: T): T => { disposables.push(o); return o }

  const unit = own(new THREE.BoxGeometry(1, 1, 1))
  const edges = own(new THREE.EdgesGeometry(unit))
  const edgeMat = own(new THREE.LineBasicMaterial({ color: 0x6b7686, transparent: true, opacity: 0.55 }))
  const mats = {
    'wall-exterior': own(new THREE.MeshStandardMaterial({ color: 0xd9d6cc, roughness: 0.9 })),
    'wall-interior': own(new THREE.MeshStandardMaterial({ color: 0xf0eee8, roughness: 0.9 })),
    glass: own(new THREE.MeshStandardMaterial({ color: 0x9cc7e6, transparent: true, opacity: 0.4, roughness: 0.1 })),
    roof: own(new THREE.MeshStandardMaterial({ color: 0xa0603a, roughness: 0.8 })),
    slab: own(new THREE.MeshStandardMaterial({ color: 0xb9b6ad, roughness: 0.95 })),
    stair: own(new THREE.MeshStandardMaterial({ color: 0xc2a77d, roughness: 0.8 })),
  }
  const furnitureMats = new Map<number, THREE.MeshStandardMaterial>()

  for (const b of model.boxes) {
    let mat: THREE.Material
    if (b.kind === 'furniture') {
      const color = FURNITURE_COLOR[b.furniture ?? 'table']
      let m = furnitureMats.get(color)
      if (!m) { m = own(new THREE.MeshStandardMaterial({ color, roughness: 0.7 })); furnitureMats.set(color, m) }
      mat = m
    } else mat = mats[b.kind]
    const mesh = new THREE.Mesh(unit, mat)
    mesh.scale.set(b.sx, b.sy, b.sz)
    mesh.position.set(b.cx, b.cy, b.cz)
    mesh.rotation.y = b.rotY
    mesh.name = b.kind
    group.add(mesh)
    if (b.kind !== 'glass' && b.kind !== 'roof') {
      const line = new THREE.LineSegments(edges, edgeMat)
      line.scale.copy(mesh.scale); line.position.copy(mesh.position); line.rotation.copy(mesh.rotation)
      group.add(line)
    }
  }

  // Sol des pièces : un polygone par pièce, à la hauteur 0. Les points du plan (x, y) deviennent (x, -y) avant la rotation à plat.
  const floorMat = own(new THREE.MeshStandardMaterial({ color: 0xc9b99c, roughness: 0.95, side: THREE.DoubleSide }))
  for (const f of model.floors) {
    const shape = new THREE.Shape(f.points.map((p) => new THREE.Vector2(p[0], -p[1])))
    const geo = own(new THREE.ShapeGeometry(shape))
    const mesh = new THREE.Mesh(geo, floorMat)
    mesh.rotation.x = -Math.PI / 2
    mesh.position.y = f.z + 2
    mesh.name = 'floor'
    group.add(mesh)
  }
  const roofMat = own(new THREE.MeshStandardMaterial({ color: 0xa0603a, roughness: 0.8, side: THREE.DoubleSide, flatShading: true }))
  for (const r of model.roofs) {
    const mesh = new THREE.Mesh(own(gableGeometry(r)), roofMat)
    mesh.name = 'roof-gable'
    group.add(mesh)
  }
  return { group, dispose: () => disposables.forEach((d) => d.dispose()) }
}

interface Props {
  /** Plan du niveau en cours d'édition (celui que l'on voit, même non enregistré). */
  doc: PlanDocument
  /** Tous les niveaux du projet qui ont un plan, dont le niveau courant : active la vue « maison complète ». */
  house?: HouseLevel[]
}

/**
 * Maquette 3D du plan affiché (même PlanDocument que l'éditeur 2D). Rotation au doigt ou à la souris, pincement et molette
 * pour zoomer, deux doigts (ou clic droit) pour déplacer. Le rendu n'est recalculé qu'à chaque mouvement : pas de boucle
 * d'animation continue, donc pas de batterie gaspillée sur mobile.
 */
export function Plan3D({ doc, house }: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const ctx = useRef<{ renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera; controls: OrbitControls; render: () => void; content: ReturnType<typeof buildScene> | null; model: Model3D | null } | null>(null)
  const [preset, setPreset] = useState<Preset>('maquette')
  const [roof, setRoof] = useState(false)
  const [whole, setWhole] = useState(false)
  const [roofKind, setRoofKind] = useState<'none' | 'flat' | 'gable'>('gable')
  const [align, setAlign] = useState<'corner' | 'center'>('corner')
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const levelsCount = house?.filter((l) => l.doc.walls.length > 0).length ?? 0
  const showHouse = whole && levelsCount >= 2
  const [furniture, setFurniture] = useState(true)
  const [unsupported, setUnsupported] = useState(false)
  const framed = useRef(false)

  const frame = useCallback((p: Preset) => {
    const c = ctx.current
    if (!c || !c.model) return
    const { minX, minY, maxX, maxY } = c.model.bounds
    const cx = (minX + maxX) / 2000
    const cz = (minY + maxY) / 2000
    const r = Math.max(maxX - minX, maxY - minY) / 1000
    const h = c.model.height / 1000
    c.controls.target.set(cx, Math.max(1, h / 2), cz)
    if (p === 'dessus') c.camera.position.set(cx, h + r * 1.9, cz + 0.001)
    else if (p === 'exterieur') c.camera.position.set(cx + r * 1.1, h * 0.6 + r * 0.35, cz + r * 1.5)
    else c.camera.position.set(cx + r * 0.8, h + r * 1.1, cz + r * 1.25)
    c.camera.near = 0.1
    c.camera.far = r * 30 + 50
    c.camera.updateProjectionMatrix()
    c.controls.update()
    c.render()
  }, [])

  // Création de la scène, une seule fois.
  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true })
    } catch {
      setUnsupported(true)
      return
    }
    framed.current = false // nouvelle scène (y compris le double montage du mode strict) : la caméra doit être recadrée
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.domElement.style.display = 'block'
    renderer.domElement.style.touchAction = 'none'
    host.appendChild(renderer.domElement)
    const scene = new THREE.Scene()
    scene.background = new THREE.Color(0xe9eae6)
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f98, 1.15))
    const sun = new THREE.DirectionalLight(0xffffff, 1.4)
    sun.position.set(8, 14, 6)
    scene.add(sun)
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 500)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.maxPolarAngle = Math.PI / 2 - 0.02 // jamais sous le sol
    const render = () => renderer.render(scene, camera)
    controls.addEventListener('change', render)
    ctx.current = { renderer, scene, camera, controls, render, content: null, model: null }

    const resize = () => {
      const w = Math.max(200, host.clientWidth)
      const h = Math.max(200, host.clientHeight)
      renderer.setSize(w, h)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      render()
    }
    const ro = new ResizeObserver(resize)
    ro.observe(host)
    resize()

    return () => {
      ro.disconnect()
      controls.removeEventListener('change', render)
      controls.dispose()
      ctx.current?.content?.dispose()
      renderer.dispose()
      renderer.domElement.remove()
      ctx.current = null
    }
  }, [])

  // (Re)construction du modèle quand le plan ou les options changent ; le cadrage de la caméra n'est refait que la première fois.
  useEffect(() => {
    const c = ctx.current
    if (!c) return
    const model = showHouse && house ? buildHouse3D(house, { furniture, roof: roofKind, align, hidden }) : buildModel3D(doc, { furniture, roof })
    if (c.content) { c.scene.remove(c.content.group); c.content.dispose() }
    const content = buildScene(model)
    c.scene.add(content.group)
    c.content = content
    c.model = model
    if (!framed.current && doc.walls.length > 0) { framed.current = true; frame(preset) } else c.render()
  }, [doc, house, showHouse, roofKind, align, hidden, furniture, roof, frame, preset])

  function choose(p: Preset) {
    setPreset(p)
    // Dessus et maquette : on voit l'intérieur, donc sans toit ; extérieur : avec toit.
    setRoof(p === 'exterieur')
    framed.current = true
    window.requestAnimationFrame(() => frame(p))
  }

  return (
    <section className="border border-encre bg-blanc p-3 sm:p-4" aria-labelledby="plan3d-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="plan3d-title" className="text-xl">Maquette 3D</h3>
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Vue de la maquette">
          {PRESETS.map((p) => (
            <Button key={p.id} variant={preset === p.id ? 'primary' : 'secondary'} aria-pressed={preset === p.id} onClick={() => choose(p.id)}>{p.label}</Button>
          ))}
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
        {levelsCount >= 2 && (
          <label className="flex min-h-touch items-center gap-1.5 text-sm font-semibold md:min-h-0"><input type="checkbox" className="h-4 w-4" checked={whole} onChange={(e) => { setWhole(e.target.checked); framed.current = false; setRoofKind(e.target.checked ? 'gable' : roofKind) }} /> Maison complète ({levelsCount} niveaux)</label>
        )}
        {showHouse ? (
          <>
            <label className="flex min-h-touch items-center gap-1.5 text-sm md:min-h-0">Toit
              <select aria-label="Type de toit" className="border border-trait bg-blanc px-1 py-1 text-sm" value={roofKind} onChange={(e) => setRoofKind(e.target.value as typeof roofKind)}>
                <option value="gable">À deux pentes</option><option value="flat">Plat</option><option value="none">Aucun</option>
              </select>
            </label>
            <label className="flex min-h-touch items-center gap-1.5 text-sm md:min-h-0">Alignement
              <select aria-label="Alignement des niveaux" className="border border-trait bg-blanc px-1 py-1 text-sm" value={align} onChange={(e) => setAlign(e.target.value as typeof align)}>
                <option value="corner">Coin nord-ouest</option><option value="center">Centré</option>
              </select>
            </label>
            {(house ?? []).filter((l) => l.doc.walls.length > 0).map((l) => (
              <label key={l.id} className="flex min-h-touch items-center gap-1.5 text-sm md:min-h-0">
                <input type="checkbox" className="h-4 w-4" checked={!hidden.has(l.id)} onChange={(e) => setHidden((cur) => { const n = new Set(cur); if (e.target.checked) n.delete(l.id); else n.add(l.id); return n })} /> {l.name}
              </label>
            ))}
          </>
        ) : (
          <label className="flex min-h-touch items-center gap-1.5 text-sm md:min-h-0"><input type="checkbox" className="h-4 w-4" checked={roof} onChange={(e) => setRoof(e.target.checked)} /> Toit</label>
        )}
        <label className="flex min-h-touch items-center gap-1.5 text-sm md:min-h-0"><input type="checkbox" className="h-4 w-4" checked={furniture} onChange={(e) => setFurniture(e.target.checked)} /> Mobilier indicatif</label>
        <span className="text-xs text-doux">{showHouse ? 'Les plans de chaque niveau sont indépendants : leur superposition est une présentation, pas une vérification de structure.' : 'Même plan que l’éditeur 2D : murs, portes et fenêtres percés comme dessinés.'}</span>
      </div>
      {unsupported ? (
        <p role="alert" className="mt-3 border border-brique bg-brique-pale p-3 text-sm text-brique">Ce navigateur ou cet appareil n’active pas WebGL : la maquette 3D ne peut pas s’afficher. Le plan 2D n’est pas affecté.</p>
      ) : (
        <div className="relative mt-3">
          <div ref={hostRef} className="h-[62dvh] min-h-[320px] max-h-[720px] w-full overflow-hidden border border-trait md:h-[560px]" role="img" aria-label="Maquette 3D du plan. Glissez pour tourner, pincez ou utilisez la molette pour zoomer, deux doigts pour déplacer." />
          {doc.walls.length === 0 && <p className="pointer-events-none absolute inset-0 grid place-items-center text-sm text-doux">Dessinez des murs pour voir la maquette.</p>}
          <p className="pointer-events-none absolute bottom-2 left-2 max-w-[calc(100%-1rem)] border border-trait bg-blanc px-2 py-1 text-[11px] leading-4 text-doux sm:text-xs">Glisser : tourner · pincer ou molette : zoomer · deux doigts : déplacer</p>
        </div>
      )}
    </section>
  )
}