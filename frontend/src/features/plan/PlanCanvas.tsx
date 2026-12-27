import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type WheelEvent } from 'react'
import { area2, pointInPolygon, type PlanDocument, type PlanWall, type Pt, wallLength } from '../../lib/plan'
import {
  constrainOrtho, formatLength, moveVertex, nearestWall, planBounds, projectOnWall, slideOpening, snapPoint, translateElement,
  OPENING_DEFAULTS, type EditorAction, type EditorState, type Selection, type Tool,
} from '../../lib/planEditor'

interface View { x: number; y: number; scale: number }
type Drag =
  | { mode: 'pan'; startClient: [number, number]; startView: View }
  | { mode: 'element'; sel: NonNullable<Selection>; start: Pt }
  | { mode: 'vertex'; sel: { kind: 'wall' | 'room'; id: string }; index: number }
  | { mode: 'opening'; id: string }

const MIN_SCALE = 0.004
const MAX_SCALE = 0.6
const INK = 'var(--c-encre)'
const ACCENT = 'var(--c-chantier)'

/** Les quatre coins d'un mur, prolongé d'une demi-épaisseur à chaque bout (les angles se referment, dessin seulement). */
function wallPolygon(w: PlanWall): string {
  const len = wallLength(w)
  if (len === 0) return ''
  const ux = (w.b[0] - w.a[0]) / len
  const uy = (w.b[1] - w.a[1]) / len
  const h = w.thickness / 2
  const ax = w.a[0] - ux * h, ay = w.a[1] - uy * h
  const bx = w.b[0] + ux * h, by = w.b[1] + uy * h
  const nx = -uy * h, ny = ux * h
  return `${ax + nx},${ay + ny} ${bx + nx},${by + ny} ${bx - nx},${by - ny} ${ax - nx},${ay - ny}`
}

const angleDeg = (w: PlanWall): number => (Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]) * 180) / Math.PI
const areaLabel = (points: Pt[]): string => `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(area2(points) / 2 / 1_000_000)} m²`


/**
 * Où écrire la longueur d'un mur sans encombrer le dessin : à l'EXTÉRIEUR d'un mur de façade (le côté sans pièce). Un mur
 * intérieur n'est coté que s'il est choisi (la pièce porte déjà ses dimensions). Renvoie null : pas de cotation.
 */
function dimensionAnchor(w: PlanWall, doc: PlanDocument, selected: boolean, gap: number): { x: number; y: number; angle: number } | null {
  const len = wallLength(w)
  if (len === 0) return null
  const ux = (w.b[0] - w.a[0]) / len
  const uy = (w.b[1] - w.a[1]) / len
  const nx = -uy
  const ny = ux
  const mx = (w.a[0] + w.b[0]) / 2
  const my = (w.a[1] + w.b[1]) / 2
  const probe = w.thickness / 2 + 150
  const inside = (sign: number): boolean => doc.rooms.some((r) => pointInPolygon([Math.round(mx + sign * nx * probe), Math.round(my + sign * ny * probe)], r.points) !== -1)
  const plus = inside(1)
  const minus = inside(-1)
  if (plus && minus && !selected) return null
  const side = plus && !minus ? -1 : minus && !plus ? 1 : 1
  const off = w.thickness / 2 + gap
  let angle = (Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]) * 180) / Math.PI
  if (angle > 90 || angle < -90) angle += 180
  return { x: mx + side * nx * off, y: my + side * ny * off, angle }
}

/** Dimensions d'une pièce rectangulaire à côtés horizontaux et verticaux : « 4,00 × 3,50 m ». Autre forme : null. */
function roomDimensions(points: Pt[]): string | null {
  if (points.length !== 4) return null
  const xs = [...new Set(points.map((p) => p[0]))]
  const ys = [...new Set(points.map((p) => p[1]))]
  if (xs.length !== 2 || ys.length !== 2) return null
  return `${formatLength(Math.abs(xs[1] - xs[0])).replace(' m', '')} × ${formatLength(Math.abs(ys[1] - ys[0]))}`  // « 4,00 × 3,50 m »
}

const TOOL_CURSOR: Record<Tool, string> = { select: 'default', wall: 'crosshair', room: 'crosshair', door: 'copy', window: 'copy', delete: 'not-allowed' }

interface Props {
  state: EditorState
  dispatch: Dispatch<EditorAction>
  showDimensions: boolean
}

/**
 * Plan interactif en SVG (mesures en millimètres). Les gestes sont traduits en actions de lib/planEditor.ts ; ce composant
 * ne décide d'aucune règle de plan. Souris, stylet et un doigt (pas de pincement) ; clavier : voir l'aide de l'éditeur.
 */
export function PlanCanvas({ state, dispatch, showDimensions }: Props) {
  const { doc, tool, selection, ortho, grid } = state
  const containerRef = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const [size, setSize] = useState({ w: 900, h: 600 })
  const [view, setView] = useState<View>({ x: -1000, y: -1000, scale: 0.08 })
  const [hover, setHover] = useState<{ point: Pt; snapped: 'point' | 'grid' } | null>(null)
  const [wallStart, setWallStart] = useState<Pt | null>(null)
  const [roomDraft, setRoomDraft] = useState<Pt[]>([])
  const [spaceDown, setSpaceDown] = useState(false)
  const drag = useRef<Drag | null>(null)
  const fitted = useRef(false)
  // Tactile : doigts posés (pincement à deux doigts), geste « toucher » en attente (outils de dessin) et vue déplacée par l'utilisateur.
  const pointers = useRef(new Map<number, [number, number]>())
  const pinch = useRef<{ dist: number; mid: [number, number]; view: View } | null>(null)
  const pinched = useRef(false)
  const tap = useRef<{ id: number; at: [number, number]; raw: Pt; el: string | null } | null>(null)
  const userMoved = useRef(false)
  const [coarse, setCoarse] = useState(() => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches)
  // Zones à toucher plus grandes avec un doigt qu'avec une souris.
  const k = coarse ? 1.7 : 1

  // Taille du conteneur
  useEffect(() => {
    const el = containerRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([entry]) => {
      setSize({ w: Math.max(200, entry.contentRect.width), h: Math.max(200, entry.contentRect.height) })
      // Rotation du téléphone, redimensionnement de la fenêtre : on recadre tant que l'utilisateur n'a pas déplacé la vue.
      if (!userMoved.current) fitted.current = false
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia('(pointer: coarse)')
    const on = () => setCoarse(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])

  const fit = useCallback(() => {
    const b = planBounds(doc)
    if (!b) { setView({ x: -1000, y: -1000, scale: size.w / 12000 }); return }
    const bw = Math.max(1000, b.maxX - b.minX)
    const bh = Math.max(1000, b.maxY - b.minY)
    const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.min((size.w - 100) / bw, (size.h - 100) / bh)))
    setView({ scale, x: b.minX - (size.w / scale - bw) / 2, y: b.minY - (size.h / scale - bh) / 2 })
  }, [doc, size.w, size.h])

  // Cadrage automatique à l'ouverture du plan (une fois que la taille est connue), jamais ensuite : on ne bouge pas la vue sous les doigts.
  useEffect(() => {
    if (!fitted.current && size.w > 0) { fit(); fitted.current = true }
  }, [fit, size.w])

  const toMm = useCallback((clientX: number, clientY: number): Pt => {
    const r = svgRef.current?.getBoundingClientRect()
    const left = r?.left ?? 0
    const top = r?.top ?? 0
    return [view.x + (clientX - left) / view.scale, view.y + (clientY - top) / view.scale]
  }, [view])

  const px = (n: number) => n / view.scale // pixels écran -> mm
  const snapRadius = px(14 * k)

  const snapped = useCallback((raw: Pt, from?: Pt | null): { point: Pt; snapped: 'point' | 'grid' } => {
    const s = snapPoint(raw, doc, grid, snapRadius)
    if (from && ortho && s.snapped === 'grid') return { point: constrainOrtho(from, s.point), snapped: s.snapped }
    return s
  }, [doc, grid, ortho, snapRadius])

  // --- Souris, stylet et doigts
  const dist2 = (a: [number, number], b: [number, number]): number => Math.hypot(a[0] - b[0], a[1] - b[1])

  function startPinch(svg: SVGSVGElement) {
    const [p, q] = [...pointers.current.values()]
    const r = svg.getBoundingClientRect()
    pinch.current = { dist: Math.max(1, dist2(p, q)), mid: [(p[0] + q[0]) / 2 - r.left, (p[1] + q[1]) / 2 - r.top], view }
    pinched.current = true
    tap.current = null
    // Un glissement commencé par le premier doigt est terminé : le pincement ne déplace jamais un mur par accident.
    if (drag.current && drag.current.mode !== 'pan') dispatch({ type: 'dragEnd' })
    drag.current = null
  }

  /** Action d'un outil de dessin à un point (clic de souris, ou toucher bref d'un doigt). */
  function applyTool(raw: Pt, el: string | null) {
    if (tool === 'delete') {
      if (el) {
        const [kind, id] = el.split(':') as ['wall' | 'opening' | 'room', string]
        dispatch({ type: 'delete', selection: { kind, id } })
      }
      return
    }

    if (tool === 'wall') {
      const { point } = snapped(raw, wallStart)
      if (!wallStart) { setWallStart(point); return }
      if (point[0] === wallStart[0] && point[1] === wallStart[1]) return
      dispatch({ type: 'addWall', a: wallStart, b: point, kind: 'interior' })
      setWallStart(point) // le tracé continue depuis le dernier point
      return
    }

    if (tool === 'room') {
      const { point } = snapped(raw, roomDraft[roomDraft.length - 1] ?? null)
      const first = roomDraft[0]
      if (roomDraft.length >= 3 && first && Math.hypot(point[0] - first[0], point[1] - first[1]) <= snapRadius) { closeRoom(); return }
      if (roomDraft.some((p) => p[0] === point[0] && p[1] === point[1])) return
      setRoomDraft([...roomDraft, point])
      return
    }

    if (tool === 'door' || tool === 'window') {
      const hit = nearestWall(raw, doc, px(18 * k) + 100)
      if (!hit) { dispatch({ type: 'select', selection: null }); return }
      dispatch({ type: 'addOpening', wallId: hit.wall.id, center: hit.along, kind: tool === 'door' ? 'door' : 'window' })
    }
  }

  function onPointerDown(e: ReactPointerEvent<SVGSVGElement>) {
    containerRef.current?.focus()
    const target = e.target as Element
    const raw = toMm(e.clientX, e.clientY)

    // Deux doigts : pincement (zoom) et déplacement de la vue, quel que soit l'outil.
    pointers.current.set(e.pointerId, [e.clientX, e.clientY])
    if (pointers.current.size >= 2) {
      e.currentTarget.setPointerCapture(e.pointerId)
      if (pointers.current.size === 2) startPinch(e.currentTarget)
      userMoved.current = true
      return
    }
    pinched.current = false

    if (e.button === 1 || spaceDown) {
      drag.current = { mode: 'pan', startClient: [e.clientX, e.clientY], startView: view }
      userMoved.current = true
      e.currentTarget.setPointerCapture(e.pointerId)
      return
    }
    if (e.button === 2) { // clic droit : termine un tracé en cours
      setWallStart(null); setRoomDraft([])
      return
    }
    if (e.button !== 0) return

    const handle = target.closest('[data-handle]')?.getAttribute('data-handle')
    const el = target.closest('[data-el]')?.getAttribute('data-el') ?? null

    if (tool === 'select') {
      if (handle) {
        const [kind, id, idx] = handle.split(':')
        drag.current = { mode: 'vertex', sel: { kind: kind as 'wall' | 'room', id }, index: Number(idx) }
        dispatch({ type: 'dragStart' })
        e.currentTarget.setPointerCapture(e.pointerId)
        return
      }
      if (el) {
        const [kind, id] = el.split(':') as ['wall' | 'opening' | 'room', string]
        dispatch({ type: 'select', selection: { kind, id } })
        if (kind === 'opening') drag.current = { mode: 'opening', id }
        else drag.current = { mode: 'element', sel: { kind, id }, start: snapPoint(raw, doc, grid, 0).point }
        dispatch({ type: 'dragStart' })
        e.currentTarget.setPointerCapture(e.pointerId)
        return
      }
      dispatch({ type: 'select', selection: null })
      drag.current = { mode: 'pan', startClient: [e.clientX, e.clientY], startView: view }
      e.currentTarget.setPointerCapture(e.pointerId)
      return
    }

    // Doigt avec un outil de dessin : l'action se fait au LEVER du doigt s'il n'a pas bougé (toucher bref) ; sinon il déplace la vue.
    // Ainsi un pincement ou un glissement ne pose jamais de point par accident.
    if (e.pointerType === 'touch') {
      tap.current = { id: e.pointerId, at: [e.clientX, e.clientY], raw, el }
      drag.current = { mode: 'pan', startClient: [e.clientX, e.clientY], startView: view }
      e.currentTarget.setPointerCapture(e.pointerId)
      return
    }

    applyTool(raw, el)
  }

  function closeRoom() {
    if (roomDraft.length < 3) return
    dispatch({ type: 'addRoom', points: roomDraft })
    setRoomDraft([])
    dispatch({ type: 'setTool', tool: 'select' })
  }

  function onPointerMove(e: ReactPointerEvent<SVGSVGElement>) {
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, [e.clientX, e.clientY])
    const pc = pinch.current
    if (pc && pointers.current.size >= 2) {
      const [p, q] = [...pointers.current.values()]
      const r = svgRef.current?.getBoundingClientRect()
      const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, pc.view.scale * (dist2(p, q) / pc.dist)))
      const mid: [number, number] = [(p[0] + q[0]) / 2 - (r?.left ?? 0), (p[1] + q[1]) / 2 - (r?.top ?? 0)]
      // Le point du plan sous les doigts au début du geste reste sous les doigts : zoom et déplacement en un seul geste.
      const wx = pc.view.x + pc.mid[0] / pc.view.scale
      const wy = pc.view.y + pc.mid[1] / pc.view.scale
      setView({ scale, x: wx - mid[0] / scale, y: wy - mid[1] / scale })
      return
    }
    const raw = toMm(e.clientX, e.clientY)
    const d = drag.current

    if (d?.mode === 'pan') {
      userMoved.current = true
      const dx = (e.clientX - d.startClient[0]) / d.startView.scale
      const dy = (e.clientY - d.startClient[1]) / d.startView.scale
      setView({ ...d.startView, x: d.startView.x - dx, y: d.startView.y - dy })
      return
    }
    if (d?.mode === 'element' && state.dragBase) {
      const cur = snapPoint(raw, state.dragBase, grid, 0).point
      dispatch({ type: 'dragMove', doc: translateElement(state.dragBase, d.sel, cur[0] - d.start[0], cur[1] - d.start[1]) })
      return
    }
    if (d?.mode === 'vertex' && state.dragBase) {
      let from: Pt | null = null
      if (d.sel.kind === 'wall') {
        const w = state.dragBase.walls.find((x) => x.id === d.sel.id)
        if (w) from = d.index === 0 ? w.b : w.a
      }
      const s = snapPoint(raw, state.dragBase, grid, snapRadius)
      const point = from && ortho && s.snapped === 'grid' ? constrainOrtho(from, s.point) : s.point
      dispatch({ type: 'dragMove', doc: moveVertex(state.dragBase, d.sel, d.index, point) })
      return
    }
    if (d?.mode === 'opening' && state.dragBase) {
      const o = state.dragBase.openings.find((x) => x.id === d.id)
      const wall = o && state.dragBase.walls.find((w) => w.id === o.wallId)
      if (wall) {
        const next = slideOpening(state.dragBase, d.id, projectOnWall(raw, wall).along)
        if (next) dispatch({ type: 'dragMove', doc: next })
      }
      return
    }

    if (tool === 'select' || tool === 'delete') { setHover(null); return }
    const from = tool === 'wall' ? wallStart : tool === 'room' ? roomDraft[roomDraft.length - 1] ?? null : null
    setHover(tool === 'door' || tool === 'window' ? { point: raw, snapped: 'grid' } : snapped(raw, from))
  }

  function onPointerUp(e: ReactPointerEvent<SVGSVGElement>) {
    pointers.current.delete(e.pointerId)
    if (pointers.current.size < 2) pinch.current = null
    const t = tap.current
    if (t && t.id === e.pointerId) {
      tap.current = null
      // Toucher bref (moins de 10 px de déplacement, sans pincement) : c'est un clic d'outil, pas un déplacement de la vue.
      if (!pinched.current && e.type === 'pointerup' && dist2(t.at, [e.clientX, e.clientY]) < 10) {
        drag.current = null
        if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
        applyTool(t.raw, t.el)
        return
      }
    }
    if (pointers.current.size === 0) pinched.current = false
    if (drag.current) {
      if (drag.current.mode !== 'pan') dispatch({ type: 'dragEnd' })
      drag.current = null
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
    }
  }

  function onWheel(e: WheelEvent<SVGSVGElement>) {
    userMoved.current = true
    const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15
    const at = toMm(e.clientX, e.clientY)
    const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, view.scale * factor))
    const r = svgRef.current?.getBoundingClientRect()
    const sx = e.clientX - (r?.left ?? 0)
    const sy = e.clientY - (r?.top ?? 0)
    setView({ scale, x: at[0] - sx / scale, y: at[1] - sy / scale })
  }

  const zoomBy = (factor: number) => { userMoved.current = true; setView((v) => {
    const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, v.scale * factor))
    const cx = v.x + size.w / 2 / v.scale
    const cy = v.y + size.h / 2 / v.scale
    return { scale, x: cx - size.w / 2 / scale, y: cy - size.h / 2 / scale }
  }) }

  // --- Clavier
  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).tagName === 'SELECT' || (e.target as HTMLElement).tagName === 'TEXTAREA') return
    const mod = e.ctrlKey || e.metaKey
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); dispatch({ type: e.shiftKey ? 'redo' : 'undo' }); return }
    if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); dispatch({ type: 'redo' }); return }
    if (e.key === ' ') { e.preventDefault(); setSpaceDown(true); return }
    if (e.key === 'Escape') {
      if (wallStart || roomDraft.length > 0) { setWallStart(null); setRoomDraft([]) } else dispatch({ type: 'setTool', tool: 'select' })
      return
    }
    if (e.key === 'Enter' && tool === 'room') { closeRoom(); return }
    if ((e.key === 'Delete' || e.key === 'Backspace') && selection) { e.preventDefault(); dispatch({ type: 'delete', selection }); return }
    if (e.key === '+' || e.key === '=') { zoomBy(1.25); return }
    if (e.key === '-') { zoomBy(1 / 1.25); return }
    if (e.key === '0') { fit(); return }
    const arrow: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
    if (arrow[e.key] && selection && (selection.kind === 'wall' || selection.kind === 'room')) {
      e.preventDefault()
      const step = e.shiftKey ? grid * 5 : grid
      dispatch({ type: 'replace', doc: translateElement(doc, selection, arrow[e.key][0] * step, arrow[e.key][1] * step), keepSelection: true })
      return
    }
    const shortcut: Record<string, Tool> = { v: 'select', w: 'wall', r: 'room', d: 'door', f: 'window', x: 'delete' }
    if (!mod && shortcut[e.key.toLowerCase()]) { setWallStart(null); setRoomDraft([]); dispatch({ type: 'setTool', tool: shortcut[e.key.toLowerCase()] }) }
  }

  // Changer d'outil abandonne un tracé commencé.
  useEffect(() => { setWallStart(null); setRoomDraft([]); setHover(null) }, [tool])

  const fs = (n: number) => n / view.scale // taille de police : n pixels écran, exprimée en mm
  const viewBox = `${view.x} ${view.y} ${size.w / view.scale} ${size.h / view.scale}`

  // Grille : seulement si elle reste lisible à l'écran.
  const gridLines = useMemo(() => {
    const out: JSX.Element[] = []
    const x0 = Math.floor(view.x / 1000) * 1000
    const y0 = Math.floor(view.y / 1000) * 1000
    const x1 = view.x + size.w / view.scale
    const y1 = view.y + size.h / view.scale
    const step = grid * view.scale >= 9 ? grid : 1000 * view.scale >= 9 ? 1000 : 0
    if (step === 0) return out
    const sx = Math.floor(view.x / step) * step
    const sy = Math.floor(view.y / step) * step
    for (let x = sx; x <= x1; x += step) out.push(<line key={`gx${x}`} x1={x} y1={y0 - 1000} x2={x} y2={y1} stroke="var(--c-trait)" strokeWidth={(x % 1000 === 0 ? 1 : 0.5) / view.scale} opacity={x % 1000 === 0 ? 0.9 : 0.5} />)
    for (let y = sy; y <= y1; y += step) out.push(<line key={`gy${y}`} x1={x0 - 1000} y1={y} x2={x1} y2={y} stroke="var(--c-trait)" strokeWidth={(y % 1000 === 0 ? 1 : 0.5) / view.scale} opacity={y % 1000 === 0 ? 0.9 : 0.5} />)
    return out
  }, [view, size, grid])

  const wallById = useMemo(() => new Map(doc.walls.map((w) => [w.id, w])), [doc.walls])
  const isSel = (kind: 'wall' | 'opening' | 'room', id: string) => selection?.kind === kind && selection.id === id

  // Ouverture fantôme sous le curseur (outils porte et fenêtre)
  const ghost = useMemo(() => {
    if ((tool !== 'door' && tool !== 'window') || !hover) return null
    const hit = nearestWall(hover.point, doc, px(18 * k) + 100)
    if (!hit) return null
    const d = OPENING_DEFAULTS[tool === 'door' ? 'door' : 'window']
    return { wall: hit.wall, offset: Math.min(Math.floor(wallLength(hit.wall) - d.width), Math.max(0, Math.round(hit.along - d.width / 2))), width: d.width }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tool, hover, doc, view.scale])

  const previewEnd = wallStart && hover ? hover.point : null

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onKeyUp={(e) => { if (e.key === ' ') setSpaceDown(false) }}
      aria-label="Zone de dessin du plan. Au doigt : glissez pour déplacer la vue, pincez pour zoomer. Raccourcis : V sélection, W mur, R pièce, D porte, F fenêtre, X supprimer, Échap annule, Ctrl+Z annule, flèches déplacent l’élément choisi, plus et moins zooment."
      className="relative h-full min-h-[320px] w-full touch-none overflow-hidden overscroll-contain border border-trait bg-blanc outline-none focus-visible:ring-2 focus-visible:ring-chantier"
    >
      <svg
        ref={svgRef}
        role="img"
        aria-label={`Plan : ${doc.rooms.length} pièce(s), ${doc.walls.length} mur(s), ${doc.openings.length} ouverture(s)`}
        width={size.w}
        height={size.h}
        viewBox={viewBox}
        style={{ cursor: spaceDown ? 'grab' : TOOL_CURSOR[tool], touchAction: 'none', display: 'block' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={() => setHover(null)}
        onWheel={onWheel}
        onDoubleClick={() => { if (tool === 'wall') setWallStart(null); if (tool === 'room') closeRoom() }}
        onContextMenu={(e) => e.preventDefault()}
        fontFamily="IBM Plex Sans, Arial, sans-serif"
      >
        <rect x={view.x} y={view.y} width={size.w / view.scale} height={size.h / view.scale} fill="var(--c-blanc)" />
        {gridLines}

        {/* Pièces */}
        {doc.rooms.map((r) => {
          const c = r.points.reduce<Pt>((acc, p) => [acc[0] + p[0] / r.points.length, acc[1] + p[1] / r.points.length], [0, 0])
          const dims = roomDimensions(r.points)
          const xsR = r.points.map((p) => p[0]), ysR = r.points.map((p) => p[1])
          const onScreenW = (Math.max(...xsR) - Math.min(...xsR)) * view.scale
          const onScreenH = (Math.max(...ysR) - Math.min(...ysR)) * view.scale
          const showName = onScreenW > 46 && onScreenH > 26
          const showDims = dims !== null && onScreenW > 90 && onScreenH > 62
          const lines = showDims ? 3 : 2
          const top = c[1] - fs(((lines - 1) * 15) / 2)
          return (
            <g key={r.id}>
              <polygon data-el={`room:${r.id}`} points={r.points.map((p) => p.join(',')).join(' ')} style={{ fill: isSel('room', r.id) ? 'var(--c-chantier-pale)' : 'var(--c-beton)' }} fillOpacity={isSel('room', r.id) ? 1 : 0.85} stroke={isSel('room', r.id) ? ACCENT : 'none'} strokeWidth={2 / view.scale} />
              {showName && (
                <>
                  <text x={c[0]} y={top} textAnchor="middle" dominantBaseline="middle" fontSize={fs(13)} fontWeight={700} fill={INK} pointerEvents="none">{r.name}</text>
                  <text x={c[0]} y={top + fs(15)} textAnchor="middle" dominantBaseline="middle" fontSize={fs(12)} fill="var(--c-doux)" pointerEvents="none">{areaLabel(r.points)}</text>
                  {showDims && <text x={c[0]} y={top + fs(30)} textAnchor="middle" dominantBaseline="middle" fontSize={fs(11)} fill="var(--c-doux)" pointerEvents="none">{dims}</text>}
                </>
              )}
            </g>
          )
        })}

        {/* Murs */}
        {doc.walls.map((w) => (
          <g key={w.id}>
            <polygon data-el={`wall:${w.id}`} points={wallPolygon(w)} style={{ fill: w.kind === 'exterior' ? 'var(--c-encre)' : 'var(--c-doux)' }} stroke={isSel('wall', w.id) ? ACCENT : 'none'} strokeWidth={3 / view.scale} />
            <line data-el={`wall:${w.id}`} x1={w.a[0]} y1={w.a[1]} x2={w.b[0]} y2={w.b[1]} stroke="transparent" strokeWidth={Math.max(w.thickness, fs(14 * k))} />
          </g>
        ))}

        {/* Ouvertures, dessinées dans le repère du mur */}
        {doc.openings.map((o) => {
          const w = wallById.get(o.wallId)
          if (!w) return null
          const t = w.thickness
          const sel = isSel('opening', o.id)
          return (
            <g key={o.id} transform={`translate(${w.a[0]} ${w.a[1]}) rotate(${angleDeg(w)})`}>
              <rect data-el={`opening:${o.id}`} x={o.offset} y={-t / 2 - 4} width={o.width} height={t + 8} fill="var(--c-blanc)" stroke={sel ? ACCENT : 'none'} strokeWidth={3 / view.scale} />
              {o.kind === 'door' && (
                <>
                  <line x1={o.offset} y1={0} x2={o.offset} y2={-o.width} stroke={INK} strokeWidth={1.5 / view.scale} pointerEvents="none" />
                  <path d={`M ${o.offset} ${-o.width} A ${o.width} ${o.width} 0 0 1 ${o.offset + o.width} 0`} fill="none" stroke={INK} strokeWidth={1 / view.scale} strokeDasharray={`${4 / view.scale} ${3 / view.scale}`} pointerEvents="none" />
                </>
              )}
              {o.kind === 'window' && (
                <>
                  <rect x={o.offset} y={-t / 2} width={o.width} height={t} fill="none" stroke={INK} strokeWidth={1.5 / view.scale} pointerEvents="none" />
                  <line x1={o.offset} y1={0} x2={o.offset + o.width} y2={0} stroke={INK} strokeWidth={1.5 / view.scale} pointerEvents="none" />
                </>
              )}
              {o.kind === 'other' && <rect x={o.offset} y={-t / 2} width={o.width} height={t} fill="none" stroke={INK} strokeWidth={1.5 / view.scale} strokeDasharray={`${4 / view.scale} ${3 / view.scale}`} pointerEvents="none" />}
            </g>
          )
        })}

        {/* Cotations : à l'extérieur des murs de façade, jamais sur le texte des pièces ; un mur intérieur n'est coté que s'il est choisi */}
        {doc.walls.map((w) => {
          const selected = isSel('wall', w.id)
          if (!showDimensions && !selected) return null
          if (!selected && wallLength(w) * view.scale < 48) return null
          const at = dimensionAnchor(w, doc, selected, fs(10))
          if (!at) return null
          const common = { transform: `translate(${at.x} ${at.y}) rotate(${at.angle})`, textAnchor: 'middle' as const, dominantBaseline: 'middle' as const, fontSize: fs(11), fontWeight: 600, pointerEvents: 'none' as const }
          return (
            <g key={`d${w.id}`}>
              {/* Contour blanc sous le texte (deux textes, pour fonctionner partout) : lisible sur un mur voisin ou la grille */}
              <text {...common} fill="var(--c-blanc)" stroke="var(--c-blanc)" strokeWidth={fs(4)} strokeLinejoin="round">{formatLength(wallLength(w))}</text>
              <text {...common} fill="var(--c-chantier-fonce)">{formatLength(wallLength(w))}</text>
            </g>
          )
        })}

        {/* Poignées de l'élément choisi */}
        {selection?.kind === 'wall' && wallById.get(selection.id) && (['a', 'b'] as const).map((end, i) => {
          const p = wallById.get(selection.id)![end]
          return <circle key={end} data-handle={`wall:${selection.id}:${i}`} cx={p[0]} cy={p[1]} r={fs(7 * k)} fill="var(--c-blanc)" stroke={ACCENT} strokeWidth={2 / view.scale} style={{ cursor: 'move' }} />
        })}
        {selection?.kind === 'room' && doc.rooms.find((r) => r.id === selection.id)?.points.map((p, i) => (
          <circle key={i} data-handle={`room:${selection.id}:${i}`} cx={p[0]} cy={p[1]} r={fs(7 * k)} fill="var(--c-blanc)" stroke={ACCENT} strokeWidth={2 / view.scale} style={{ cursor: 'move' }} />
        ))}

        {/* Tracés en cours */}
        {wallStart && previewEnd && (
          <g pointerEvents="none">
            <line x1={wallStart[0]} y1={wallStart[1]} x2={previewEnd[0]} y2={previewEnd[1]} stroke={ACCENT} strokeWidth={2 / view.scale} strokeDasharray={`${6 / view.scale} ${4 / view.scale}`} />
            <text x={(wallStart[0] + previewEnd[0]) / 2} y={(wallStart[1] + previewEnd[1]) / 2 - fs(8)} textAnchor="middle" fontSize={fs(12)} fontWeight={700} fill={ACCENT}>{formatLength(Math.hypot(previewEnd[0] - wallStart[0], previewEnd[1] - wallStart[1]))}</text>
          </g>
        )}
        {roomDraft.length > 0 && (
          <g pointerEvents="none">
            <polyline points={[...roomDraft, ...(hover ? [hover.point] : [])].map((p) => p.join(',')).join(' ')} fill="none" stroke={ACCENT} strokeWidth={2 / view.scale} strokeDasharray={`${6 / view.scale} ${4 / view.scale}`} />
            {roomDraft.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r={fs(i === 0 && roomDraft.length >= 3 ? 8 : 4)} fill={i === 0 ? ACCENT : 'var(--c-blanc)'} stroke={ACCENT} strokeWidth={2 / view.scale} />)}
          </g>
        )}
        {ghost && (
          <g pointerEvents="none" transform={`translate(${ghost.wall.a[0]} ${ghost.wall.a[1]}) rotate(${angleDeg(ghost.wall)})`}>
            <rect x={ghost.offset} y={-ghost.wall.thickness / 2 - 20} width={ghost.width} height={ghost.wall.thickness + 40} fill={ACCENT} opacity={0.35} />
          </g>
        )}
        {hover && (tool === 'wall' || tool === 'room') && <circle cx={hover.point[0]} cy={hover.point[1]} r={fs(hover.snapped === 'point' ? 6 : 3.5)} fill={hover.snapped === 'point' ? ACCENT : INK} pointerEvents="none" />}
      </svg>

      <div className="pointer-events-none absolute bottom-2 left-2 max-w-[calc(100%-3.5rem)] border border-trait bg-blanc px-2 py-1 text-[11px] leading-4 text-doux sm:text-xs" aria-hidden>
        {tool === 'wall' && (wallStart ? 'Cliquez le point suivant. Échap ou clic droit : terminer.' : 'Cliquez le point de départ du mur.')}
        {tool === 'room' && (roomDraft.length === 0 ? 'Cliquez les sommets de la pièce.' : roomDraft.length < 3 ? 'Continuez : 3 sommets au moins.' : 'Cliquez le premier point ou Entrée : fermer.')}
        {(tool === 'door' || tool === 'window') && (coarse ? 'Touchez un mur pour poser l’ouverture.' : 'Cliquez sur un mur pour poser l’ouverture.')}
        {tool === 'delete' && 'Cliquez un élément pour le supprimer.'}
        {tool === 'select' && (coarse ? 'Touchez un élément pour le choisir et glissez-le ; pincez pour zoomer.' : 'Glissez un élément pour le déplacer, le fond pour déplacer la vue.')}
      </div>
      <div className="absolute right-2 top-2 flex flex-col gap-1">
        <button type="button" aria-label="Zoom avant" className="h-10 w-10 border border-trait bg-blanc text-lg leading-none md:h-8 md:w-8" onClick={() => zoomBy(1.25)}>+</button>
        <button type="button" aria-label="Zoom arrière" className="h-10 w-10 border border-trait bg-blanc text-lg leading-none md:h-8 md:w-8" onClick={() => zoomBy(1 / 1.25)}>−</button>
        <button type="button" aria-label="Cadrer le plan" className="h-10 w-10 border border-trait bg-blanc text-xs md:h-8 md:w-8" onClick={() => { userMoved.current = false; fit() }}>⌂</button>
      </div>
    </div>
  )
}