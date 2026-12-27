import { lazy, Suspense, useEffect, useId, useMemo, useReducer, useState, type ReactNode } from 'react'
import { useBlocker } from 'react-router-dom'
import { AppWindow, Box, Download, Home, DoorOpen, Grid3x3, History, MousePointer2, Pentagon, PenLine, Printer, Redo2, RefreshCw, Ruler, Save, Sparkles, Trash2, Undo2 } from 'lucide-react'
import { Alert, Button, Modal, Notice } from '../../components/ui'
import { errorMessage } from '../../lib/errors'
import { summarizeOpenings } from '../../lib/floorplan'
import { autoPlanFromRooms, computeMetrics, validatePlan, wallLength, type OpeningKind, type PlanDocument, type PlanMetrics, type WallKind } from '../../lib/plan'
import {
  editorReducer, formatLength, GRID_CHOICES, initialState, isDirty, withWallLength, type EditorState, type Tool,
} from '../../lib/planEditor'
import { plansService } from '../../services/plans'
import type { PlanRevisionInfo, PlanState } from '../../types/plan'
import { PlanConflictError } from '../../types/plan'
import type { Level, Room } from '../../types/structure'
import { buildPlanDrawing, printablePage, type PaperSize } from '../../lib/planDrawing'
import type { PlanCandidate } from '../../lib/planGenerator'
import { isUpperLevel, outerSize, startingPlan } from '../../lib/planStart'
import { PlanCanvas } from './PlanCanvas'
import { HouseWizard } from './HouseWizard'
import { PlanQuantities } from './PlanQuantities'
import { PlanVariants } from './PlanVariants'

// three.js (~500 ko) n'est chargé que si l'on ouvre la maquette 3D : le reste de l'éditeur reste léger.
const Plan3D = lazy(() => import('./Plan3D').then((m) => ({ default: m.Plan3D })))

const nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 3 })
const fieldClass = 'w-full border border-trait bg-blanc px-2 py-1 text-sm'

/** Champ numérique qui n'applique la valeur qu'à la validation (sortie du champ ou Entrée) : une frappe à moitié finie ne change pas le plan. */
function NumberField({ label, value, onCommit, min, max, step = 1, suffix }: { label: string; value: number; onCommit: (n: number) => void; min?: number; max?: number; step?: number; suffix?: string }) {
  const id = useId()
  const [text, setText] = useState(String(value))
  useEffect(() => setText(String(value)), [value])
  const commit = () => {
    const n = Number(text.replace(',', '.'))
    if (text.trim() === '' || !Number.isFinite(n) || (min !== undefined && n < min) || (max !== undefined && n > max)) { setText(String(value)); return }
    if (n !== value) onCommit(n)
  }
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-semibold text-doux">{label}</label>
      <div className="flex items-center gap-1">
        <input id={id} type="number" inputMode="decimal" className={fieldClass} value={text} min={min} max={max} step={step} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') commit() }} />
        {suffix && <span className="text-xs text-doux">{suffix}</span>}
      </div>
    </div>
  )
}

const TOOLS: Array<{ tool: Tool; label: string; key: string; icon: ReactNode }> = [
  { tool: 'select', label: 'Sélection', key: 'V', icon: <MousePointer2 size={16} aria-hidden /> },
  { tool: 'wall', label: 'Mur', key: 'W', icon: <PenLine size={16} aria-hidden /> },
  { tool: 'room', label: 'Pièce', key: 'R', icon: <Pentagon size={16} aria-hidden /> },
  { tool: 'door', label: 'Porte', key: 'D', icon: <DoorOpen size={16} aria-hidden /> },
  { tool: 'window', label: 'Fenêtre', key: 'F', icon: <AppWindow size={16} aria-hidden /> },
  { tool: 'delete', label: 'Supprimer', key: 'X', icon: <Trash2 size={16} aria-hidden /> },
]

interface Props {
  level: Level
  /** Nom du projet : écrit dans le cartouche des exports. */
  projectName?: string
  /** Pièces du projet situées dans ce niveau : source du plan de départ et des liens. */
  rooms: Room[]
  initialDoc: PlanDocument
  server: PlanState
  /** Plan de départ généré automatiquement : pas encore enregistré. */
  draft: boolean
  skipped: string[]
  /** Le plan de départ a des dimensions ajustées (mode compact : surfaces conservées). */
  adjusted: boolean
  /** Autres niveaux du projet : un plan peut en être copié (un étage reprend souvent le contour du rez-de-chaussée). */
  otherLevels: Level[]
  /** Pièces de tous les niveaux du projet : elles servent à la maison coordonnée (rez-de-chaussée + étage). */
  projectRooms?: Room[]
  /** Recharge le plan enregistré (abandonne les modifications locales). */
  onReload: () => void
}

export function PlanEditor({ level, projectName, rooms, initialDoc, server: initialServer, draft, skipped, adjusted: initialAdjusted, otherLevels, projectRooms = [], onReload }: Props) {
  const [state, dispatch] = useReducer(editorReducer, initialDoc, (doc): EditorState => {
    const s = initialState(doc)
    // Un plan de départ non enregistré compte comme « modifié » : l'enregistrer est la première chose à faire.
    return draft ? { ...s, saved: { walls: [], openings: [], rooms: [] } } : s
  })
  const [server, setServer] = useState<PlanState>(initialServer)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [conflict, setConflict] = useState(false)
  const [note, setNote] = useState('')
  const [showDimensions, setShowDimensions] = useState(true)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [revisions, setRevisions] = useState<PlanRevisionInfo[] | null>(null)
  const [restoring, setRestoring] = useState<number | null>(null)
  const [adjusted, setAdjusted] = useState(initialAdjusted)
  const [regenOpen, setRegenOpen] = useState(false)
  const [copying, setCopying] = useState(false)
  const [variantsOpen, setVariantsOpen] = useState(false)
  const [view3d, setView3d] = useState(false)
  const [houseOpen, setHouseOpen] = useState(false)
  const levelsWithRooms = new Set(projectRooms.map((r) => r.levelId)).size
  // Plans enregistrés des autres niveaux, chargés à l'ouverture de la maquette : ils permettent la vue « maison complète ».
  const [otherDocs, setOtherDocs] = useState<Array<{ level: Level; doc: PlanDocument }> | null>(null)
  const otherKey = otherLevels.map((l) => l.id).join(',')
  const [paper, setPaper] = useState<PaperSize>('A3')
  const [exportFurniture, setExportFurniture] = useState(true)

  const errors = useMemo(() => validatePlan(state.doc), [state.doc])
  const valid = errors.length === 0
  const metrics: PlanMetrics | null = useMemo(() => (valid ? computeMetrics(state.doc) : null), [valid, state.doc])
  const dirty = isDirty(state)
  const isEmpty = state.doc.walls.length + state.doc.rooms.length + state.doc.openings.length === 0

  // Quitter la page avec des modifications non enregistrées : confirmation.
  useEffect(() => {
    if (!dirty) return
    const handler = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [dirty])
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname)
  useEffect(() => {
    if (blocker.state !== 'blocked') return
    if (window.confirm('Ce plan a des modifications non enregistrées. Quitter la page et les perdre ?')) blocker.proceed()
    else blocker.reset()
  }, [blocker])

  async function save() {
    if (!valid || busy) return
    setBusy(true); setError(null); setMessage(null)
    const snapshot = state.doc
    try {
      const res = await plansService.save(level.id, { baseRevision: server.revision, document: snapshot, note: note.trim() || undefined })
      setServer(res)
      dispatch({ type: 'markSaved', doc: snapshot })
      setNote('')
      setMessage(`Plan enregistré (révision ${res.revision}). Les surfaces ci-contre sont celles calculées par le serveur.`)
      setRevisions(null)
    } catch (e) {
      if (e instanceof PlanConflictError) setConflict(true)
      else setError(errorMessage(e, 'Enregistrement impossible.'))
    } finally {
      setBusy(false)
    }
  }

  /** Remplace le dessin par un nouveau plan de départ généré à partir des pièces du niveau. Annulable (Ctrl+Z) ; rien n'est enregistré. */
  function regenerate(mode: 'compact' | 'exact') {
    setRegenOpen(false)
    const hasContent = state.doc.walls.length + state.doc.rooms.length + state.doc.openings.length > 0
    if (hasContent && !window.confirm('Remplacer le dessin actuel par un nouveau plan de départ ? Vous pourrez annuler avec Ctrl+Z, et rien n’est enregistré tant que vous ne cliquez pas sur Enregistrer.')) return
    const source = rooms.map((r) => ({ id: r.id, name: r.name, length: r.length, width: r.width, height: r.height }))
    // « Compact » = le moteur de variantes (couloir central, portes et fenêtres posées) ; « exact » = dimensions saisies, sans ouvertures.
    const generated = mode === 'compact' ? startingPlan(source, { upper: isUpperLevel(level.name) }) : { ...autoPlanFromRooms(source, 'exact'), source: 'exact' as const, score: undefined }
    dispatch({ type: 'replace', doc: generated.doc })
    setAdjusted(generated.adjusted)
    const skippedNote = generated.skipped.length > 0 ? ` Non repris (dimensions manquantes) : ${generated.skipped.join(', ')}.` : ''
    const how =
      generated.source === 'couloir' ? `Nouveau plan de départ à couloir central (note ${generated.score}/100) : surfaces conservées, dimensions ajustées. Portes et fenêtres posées par le moteur : à vérifier.`
      : generated.source === 'compact' ? `Nouveau plan de départ compact (note ${generated.score}/100) : surfaces conservées, dimensions ajustées. Portes et fenêtres posées par le moteur : à vérifier.`
      : generated.source === 'exact' && mode === 'compact' ? 'Le moteur n’a pas trouvé de variante valide : dimensions exactes utilisées. Les ouvertures sont à reposer.'
      : generated.adjusted ? 'Nouveau plan de départ compact : surfaces conservées, dimensions ajustées. Les ouvertures sont à reposer.'
      : 'Nouveau plan de départ aux dimensions exactes. Les ouvertures sont à reposer.'
    setMessage(how + skippedNote)
  }

  useEffect(() => {
    if (!(view3d || variantsOpen) || otherLevels.length === 0 || otherDocs !== null) return
    let live = true
    Promise.all(otherLevels.map(async (l) => {
      try { const r = await plansService.get(l.id); return r.exists && r.document ? { level: l, doc: r.document } : null } catch { return null }
    })).then((r) => { if (live) setOtherDocs(r.filter((x): x is { level: Level; doc: PlanDocument } => x !== null)) })
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view3d, variantsOpen, otherKey, otherDocs])
  // Emprise (hors tout) du niveau juste en dessous, quand son plan est enregistré.
  const lowerEnvelope = useMemo(() => {
    const below = (otherDocs ?? []).filter((o) => o.level.order < level.order).sort((a, b) => b.level.order - a.level.order)[0]
    return below ? outerSize(below.doc) : null
  }, [otherDocs, level.order])
  const house = useMemo(
    () => (otherDocs === null ? undefined : [...otherDocs.map((o) => ({ id: o.level.id, name: o.level.name, order: o.level.order, doc: o.doc })), { id: level.id, name: level.name, order: level.order, doc: state.doc }]),
    [otherDocs, level.id, level.name, level.order, state.doc],
  )

  /** Reprend le plan d'un autre niveau (contour, murs, pièces) : les liens avec les pièces du projet sont retirés, elles appartiennent à l'autre niveau. */
  async function copyFrom(levelId: string) {
    if (!levelId) return
    const source = otherLevels.find((l) => l.id === levelId)
    setCopying(true); setError(null)
    try {
      const other = await plansService.get(levelId)
      if (!other.exists || !other.document) { setError(`Le niveau ${source?.name ?? ''} n’a pas encore de plan enregistré.`); return }
      const hasContent = state.doc.walls.length + state.doc.rooms.length + state.doc.openings.length > 0
      if (hasContent && !window.confirm(`Remplacer le dessin actuel par une copie du plan du niveau ${source?.name ?? ''} ? Vous pourrez annuler avec Ctrl+Z.`)) return
      const copy: PlanDocument = { ...other.document, rooms: other.document.rooms.map(({ roomId: _unlinked, ...r }) => r) }
      dispatch({ type: 'replace', doc: copy })
      setMessage(`Plan du niveau ${source?.name ?? ''} copié. Renommez les pièces et reliez-les aux pièces de ce niveau ; rien n’est enregistré avant de cliquer sur Enregistrer.`)
    } catch (e) {
      setError(errorMessage(e, 'Copie impossible.'))
    } finally {
      setCopying(false)
    }
  }

  /** Applique une variante du moteur : remplace le dessin (annulable, rien n'est enregistré) et garde trace du moteur dans la note de révision. */
  function applyVariant(c: PlanCandidate, engine: string) {
    const hasContent = state.doc.walls.length + state.doc.rooms.length + state.doc.openings.length > 0
    if (hasContent && !window.confirm('Remplacer le dessin actuel par cette variante ? Vous pourrez annuler avec Ctrl+Z, et rien n’est enregistré tant que vous ne cliquez pas sur Enregistrer.')) return
    dispatch({ type: 'replace', doc: c.doc })
    setAdjusted(c.mode !== 'exact')
    setNote((n) => (n.trim() === '' ? `${c.label} (${c.valid ? `note ${c.score}/100` : 'brouillon rejeté'}), moteur ${engine}` : n))
    const blocking = c.issues.filter((i) => i.severity === 'blocking').length
    setMessage(
      `${c.label} appliquée${c.valid ? ` (note ${c.score}/100)` : ` comme brouillon : ${blocking} alerte(s) bloquante(s) à corriger à la main`}. Portes et fenêtres sont posées par le moteur : vérifiez-les, rien n’est enregistré avant de cliquer sur Enregistrer.`,
    )
    setError(null)
    const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    document.getElementById('plan-canvas')?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
  }

  /** Dessin à l'échelle (cotes, cartouche, mobilier) du plan affiché. Refusé tant que le plan est invalide ou vide. */
  function drawing() {
    return buildPlanDrawing(state.doc, { title: projectName || 'Projet', level: level.name, date: new Date().toLocaleDateString('fr-FR'), paper, furniture: exportFurniture })
  }
  const slug = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'plan'

  function exportSvg() {
    const d = drawing()
    const url = URL.createObjectURL(new Blob([d.svg], { type: 'image/svg+xml' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `plan-${slug(projectName ?? 'projet')}-${slug(level.name)}-1-${d.scale}.svg`
    a.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }

  function exportPrint() {
    const d = drawing()
    const url = URL.createObjectURL(new Blob([printablePage(d, `Plan ${projectName ?? ''} ${level.name}`.trim())], { type: 'text/html' }))
    const w = window.open(url, '_blank')
    if (!w) setError('Le navigateur a bloqué la fenêtre d’impression : autorisez les fenêtres pour ce site, puis recommencez.')
    window.setTimeout(() => URL.revokeObjectURL(url), 120_000)
  }

  async function openHistory() {
    setHistoryOpen(true)
    if (revisions) return
    try { setRevisions(await plansService.revisions(level.id)) } catch (e) { setError(errorMessage(e, 'Historique indisponible.')) }
  }

  async function restore(revision: number) {
    setRestoring(revision)
    try {
      const detail = await plansService.revision(level.id, revision)
      dispatch({ type: 'replace', doc: detail.document })
      setHistoryOpen(false)
      setMessage(`Révision ${revision} chargée dans l’éditeur. Enregistrez pour la rétablir (l’historique n’est jamais effacé).`)
    } catch (e) {
      setError(errorMessage(e, 'Révision introuvable.'))
    } finally {
      setRestoring(null)
    }
  }

  const sel = state.selection
  const wall = sel?.kind === 'wall' ? state.doc.walls.find((w) => w.id === sel.id) : undefined
  const opening = sel?.kind === 'opening' ? state.doc.openings.find((o) => o.id === sel.id) : undefined
  const room = sel?.kind === 'room' ? state.doc.rooms.find((r) => r.id === sel.id) : undefined
  const roomMetrics = room && metrics ? metrics.rooms.find((r) => r.id === room.id) : undefined
  const linkedIds = new Set(state.doc.rooms.map((r) => r.roomId).filter(Boolean))
  const projectRoom = room?.roomId ? rooms.find((r) => r.id === room.roomId) : undefined
  const declared = summarizeOpenings(rooms.flatMap((r) => r.openings.map((o) => ({ label: o.label, quantity: o.quantity }))))
  const placed = summarizeOpenings(state.doc.openings.map((o) => ({ label: o.kind === 'door' ? 'porte' : o.kind === 'window' ? 'fenêtre' : 'autre', quantity: 1 })))
  const openEdgeRooms = metrics?.rooms.filter((r) => r.openEdges > 0) ?? []

  return (
    <div className="flex flex-col gap-3">
      {draft && server.revision === 0 && dirty && (
        <Alert>
          Plan de départ généré automatiquement à partir des pièces du niveau{adjusted ? ' : les surfaces sont conservées mais certaines dimensions sont ajustées (couloir calculé, murs alignés)' : ''}. Portes et fenêtres sont posées par le moteur quand c’est possible : vérifiez-les et complétez avec les outils Porte et Fenêtre. Le bouton Variantes propose d’autres dispositions et Régénérer les dimensions exactes. Rien n’est enregistré avant que vous cliquiez sur Enregistrer.
          {skipped.length > 0 && ` Non reprises (dimensions manquantes) : ${skipped.join(', ')}.`}
        </Alert>
      )}
      {isEmpty && (
        <Alert>
          {rooms.length === 0
            ? 'Ce niveau n’a pas encore de pièces : le plan de départ se génère à partir des pièces. Ajoutez des pièces à ce niveau dans la page du projet, copiez le plan d’un autre niveau (liste « Copier depuis »), ou dessinez directement avec l’outil Mur.'
            : `Ce plan est vide alors que ce niveau contient ${rooms.length} pièce(s) : cliquez sur Régénérer pour le générer à partir d’elles.`}
        </Alert>
      )}
      {message && <Notice>{message}</Notice>}
      {error && <p role="alert" className="border border-brique bg-brique-pale px-3 py-2 text-sm font-medium text-brique">{error}</p>}
      {conflict && (
        <Alert tone="erreur" action={<Button variant="secondary" onClick={() => { if (window.confirm('Recharger la dernière version enregistrée ? Vos modifications non enregistrées seront perdues.')) onReload() }}>Recharger</Button>}>
          Quelqu’un d’autre a enregistré ce plan depuis votre lecture : rien n’a été écrasé. Rechargez pour voir sa version.
        </Alert>
      )}

      {/* Barre d'outils : outils défilables sur mobile (zones tactiles de 44 px), options, puis actions qui passent à la ligne */}
      <div className="border border-trait bg-blanc" role="toolbar" aria-label="Outils de dessin">
        <div className="no-scrollbar flex items-stretch gap-1 overflow-x-auto p-2">
          {TOOLS.map((t) => (
            <button key={t.tool} type="button" aria-pressed={state.tool === t.tool} title={`${t.label} (${t.key})`} onClick={() => dispatch({ type: 'setTool', tool: t.tool })}
              className={`flex min-h-touch min-w-touch shrink-0 items-center justify-center gap-1 border px-3 text-sm md:min-h-0 md:min-w-0 md:px-2 md:py-1 ${state.tool === t.tool ? 'border-encre bg-encre text-blanc' : 'border-trait bg-blanc'}`}>
              {t.icon}<span className="hidden sm:inline">{t.label}</span><span className="sr-only sm:hidden">{t.label}</span>
            </button>
          ))}
          <span className="mx-1 w-px shrink-0 bg-trait" aria-hidden />
          <Button variant="secondary" className="shrink-0 px-3" onClick={() => dispatch({ type: 'undo' })} disabled={state.past.length === 0} aria-label="Annuler (Ctrl+Z)"><Undo2 size={16} aria-hidden /></Button>
          <Button variant="secondary" className="shrink-0 px-3" onClick={() => dispatch({ type: 'redo' })} disabled={state.future.length === 0} aria-label="Rétablir (Ctrl+Y)"><Redo2 size={16} aria-hidden /></Button>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-trait px-3 py-2">
          <label className="flex min-h-touch items-center gap-1.5 text-sm md:min-h-0"><input type="checkbox" className="h-4 w-4" checked={state.ortho} onChange={() => dispatch({ type: 'toggleOrtho' })} /> Orthogonal</label>
          <label className="flex min-h-touch items-center gap-1.5 text-sm md:min-h-0"><Grid3x3 size={14} aria-hidden />
            <select aria-label="Pas de la grille" className="border border-trait bg-blanc px-1 py-1 text-sm" value={state.grid} onChange={(e) => dispatch({ type: 'setGrid', grid: Number(e.target.value) })}>
              {GRID_CHOICES.map((g) => <option key={g} value={g}>{g} mm</option>)}
            </select>
          </label>
          <label className="flex min-h-touch items-center gap-1.5 text-sm md:min-h-0"><Ruler size={14} aria-hidden /><input type="checkbox" className="h-4 w-4" checked={showDimensions} onChange={(e) => setShowDimensions(e.target.checked)} /> Cotations</label>
          <label className="flex min-h-touch items-center gap-1.5 text-sm md:min-h-0"><input type="checkbox" className="h-4 w-4" checked={exportFurniture} onChange={(e) => setExportFurniture(e.target.checked)} /> Mobilier (export)</label>
          <label className="flex min-h-touch items-center gap-1.5 text-sm md:min-h-0">Feuille
            <select aria-label="Format de la feuille d’export" className="border border-trait bg-blanc px-1 py-1 text-sm" value={paper} onChange={(e) => setPaper(e.target.value as PaperSize)}><option value="A3">A3</option><option value="A4">A4</option></select>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-trait p-2">
          <span className="hidden text-sm text-doux md:inline" role="status">{dirty ? 'Modifications non enregistrées' : server.exists ? `Enregistré, révision ${server.revision}` : 'Aucun plan enregistré'}</span>
          <span className="flex flex-wrap items-center gap-2 md:ml-auto">
            {otherLevels.length > 0 && (
              <select aria-label="Copier le plan d’un autre niveau" className="min-h-touch border border-trait bg-blanc px-2 py-1.5 text-sm" value="" disabled={copying} onChange={(e) => void copyFrom(e.target.value)}>
                <option value="">Copier depuis…</option>
                {otherLevels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            )}
            {levelsWithRooms >= 2 && <Button variant={houseOpen ? 'primary' : 'secondary'} aria-expanded={houseOpen} onClick={() => setHouseOpen((v) => !v)} title="Conçoit le rez-de-chaussée et l’étage ensemble : même emprise, escalier, fenêtres alignées"><Home size={16} aria-hidden /> Maison R+1</Button>}
            <Button variant={view3d ? 'primary' : 'secondary'} aria-expanded={view3d} onClick={() => { setOtherDocs(null); setView3d((v) => !v) }} title="Maquette 3D du plan affiché (et de toute la maison si plusieurs niveaux ont un plan)"><Box size={16} aria-hidden /> 3D</Button>
            <Button variant={variantsOpen ? 'primary' : 'secondary'} aria-expanded={variantsOpen} onClick={() => setVariantsOpen((v) => !v)} disabled={rooms.length === 0} title="Génère plusieurs plans notés à partir des pièces du niveau"><Sparkles size={16} aria-hidden /> Variantes</Button>
            <Button variant="secondary" onClick={() => setRegenOpen(true)} disabled={rooms.length === 0} title="Remplace le dessin par un plan de départ généré à partir des pièces du niveau"><RefreshCw size={16} aria-hidden /> Régénérer</Button>
            <Button variant="secondary" onClick={exportSvg} disabled={!valid || state.doc.walls.length === 0} title="Plan vectoriel à l’échelle, avec cotes et cartouche"><Download size={16} aria-hidden /> SVG</Button>
            <Button variant="secondary" onClick={exportPrint} disabled={!valid || state.doc.walls.length === 0} title="Ouvre la feuille d’impression : Enregistrer au format PDF"><Printer size={16} aria-hidden /> PDF</Button>
            <Button variant="secondary" onClick={openHistory}><History size={16} aria-hidden /> Historique</Button>
            <Button className="hidden md:inline-flex" onClick={save} disabled={!dirty || !valid || busy} loading={busy}><Save size={16} aria-hidden /> Enregistrer</Button>
          </span>
        </div>
      </div>

      {state.notice && <p role="status" className="border border-ocre bg-ocre-pale px-3 py-2 text-sm">{state.notice}</p>}
      {!valid && (
        <div role="alert" className="border border-brique bg-brique-pale px-3 py-2 text-sm text-brique">
          <p className="font-semibold">Ce plan n’est pas enregistrable tant que :</p>
          <ul className="list-disc pl-5">{errors.map((e) => <li key={e}>{e}</li>)}</ul>
        </div>
      )}

      {view3d && (
        <Suspense fallback={<p className="border border-trait bg-blanc p-3 text-sm text-doux" role="status">Chargement de la maquette 3D…</p>}>
          <Plan3D doc={state.doc} house={house} />
        </Suspense>
      )}

      {houseOpen && (
        <HouseWizard
          levels={[level, ...otherLevels]}
          rooms={projectRooms}
          currentLevel={level}
          onClose={() => setHouseOpen(false)}
          onApplyCurrent={(doc, n) => {
            dispatch({ type: 'replace', doc })
            setAdjusted(true)
            setNote((cur) => (cur.trim() === '' ? n : cur))
            setMessage('Plan de la maison coordonnée appliqué à ce niveau : cliquez sur Enregistrer pour le conserver.')
            setError(null)
          }}
          onSaveOther={async (lv, doc, n) => {
            const cur = await plansService.get(lv.id)
            await plansService.save(lv.id, { baseRevision: cur.revision, document: doc, note: n })
            setOtherDocs(null) // la maquette 3D relira les plans enregistrés
          }}
        />
      )}

      {variantsOpen && <PlanVariants rooms={rooms} upperDefault={isUpperLevel(level.name)} lowerEnvelope={lowerEnvelope} onApply={applyVariant} onClose={() => setVariantsOpen(false)} />}

      {/* Mobile et tablette : le dessin d'abord, pleine largeur, puis les panneaux ; à partir de xl : panneaux à droite */}
      <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-2">
          <div id="plan-canvas" className="h-[62dvh] min-h-[340px] max-h-[760px] scroll-mt-20 md:h-[620px] xl:h-[min(78dvh,780px)]">
            <PlanCanvas state={state} dispatch={dispatch} showDimensions={showDimensions} />
          </div>
          {sel && (
            <div role="status" className="flex flex-wrap items-center justify-between gap-2 border border-trait bg-blanc px-3 py-2 text-sm xl:hidden">
              <span className="min-w-0 truncate font-semibold">{wall ? `Mur ${wall.id} · ${formatLength(wallLength(wall))}` : opening ? `Ouverture ${opening.id} · ${opening.width} mm` : room ? `Pièce ${room.name}` : ''}</span>
              <span className="flex items-center gap-2">
                <a href="#plan-props" className="inline-flex min-h-touch items-center px-2 underline">Propriétés</a>
                <Button variant="secondary" onClick={() => dispatch({ type: 'delete', selection: sel })} aria-label="Supprimer l’élément choisi"><Trash2 size={14} aria-hidden /></Button>
              </span>
            </div>
          )}
        </div>

        <aside id="plan-props" className="grid scroll-mt-20 content-start gap-3 md:grid-cols-2 xl:grid-cols-1" aria-label="Propriétés et métré">
          {/* Propriétés de l'élément choisi */}
          {wall && (
            <section className="border border-trait bg-blanc p-3">
              <h3 className="mb-2 text-base">Mur {wall.id}</h3>
              <div className="grid grid-cols-2 gap-2">
                <NumberField label="Longueur (m)" value={Math.round(wallLength(wall)) / 1000} min={0.1} step={0.01} onCommit={(n) => dispatch({ type: 'updateWall', id: wall.id, patch: { b: withWallLength(wall, Math.round(n * 1000)) } })} />
                <NumberField label="Épaisseur (mm)" value={wall.thickness} min={50} max={1000} step={10} onCommit={(n) => dispatch({ type: 'updateWall', id: wall.id, patch: { thickness: Math.round(n) } })} />
              </div>
              <label className="mt-2 block text-xs font-semibold text-doux">Type
                <select className={fieldClass} value={wall.kind} onChange={(e) => dispatch({ type: 'updateWall', id: wall.id, patch: { kind: e.target.value as WallKind } })}>
                  <option value="exterior">Mur extérieur</option><option value="interior">Mur intérieur</option>
                </select>
              </label>
              <p className="mt-2 text-xs text-doux">{formatLength(wallLength(wall))} · {state.doc.openings.filter((o) => o.wallId === wall.id).length} ouverture(s)</p>
              <Button variant="secondary" className="mt-2" onClick={() => dispatch({ type: 'delete', selection: sel })}><Trash2 size={14} aria-hidden /> Supprimer le mur</Button>
            </section>
          )}

          {opening && (
            <section className="border border-trait bg-blanc p-3">
              <h3 className="mb-2 text-base">Ouverture {opening.id}</h3>
              <label className="block text-xs font-semibold text-doux">Type
                <select className={fieldClass} value={opening.kind} onChange={(e) => dispatch({ type: 'updateOpening', id: opening.id, patch: { kind: e.target.value as OpeningKind } })}>
                  <option value="door">Porte</option><option value="window">Fenêtre</option><option value="other">Autre ouverture</option>
                </select>
              </label>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <NumberField label="Largeur (mm)" value={opening.width} min={300} max={6000} step={10} onCommit={(n) => dispatch({ type: 'updateOpening', id: opening.id, patch: { width: Math.round(n) } })} />
                <NumberField label="Hauteur (mm)" value={opening.height} min={300} max={4000} step={10} onCommit={(n) => dispatch({ type: 'updateOpening', id: opening.id, patch: { height: Math.round(n) } })} />
                <NumberField label="Allège (mm)" value={opening.sill} min={0} max={3000} step={10} onCommit={(n) => dispatch({ type: 'updateOpening', id: opening.id, patch: { sill: Math.round(n) } })} />
                <NumberField label="Position (mm)" value={opening.offset} min={0} step={10} onCommit={(n) => dispatch({ type: 'updateOpening', id: opening.id, patch: { offset: Math.round(n) } })} />
              </div>
              <p className="mt-2 text-xs text-doux">Position : distance depuis le début du mur {opening.wallId}. L’allège est la hauteur entre le sol et le bas de l’ouverture.</p>
              <Button variant="secondary" className="mt-2" onClick={() => dispatch({ type: 'delete', selection: sel })}><Trash2 size={14} aria-hidden /> Supprimer l’ouverture</Button>
            </section>
          )}

          {room && (
            <section className="border border-trait bg-blanc p-3">
              <h3 className="mb-2 text-base">Pièce {room.id}</h3>
              <label className="block text-xs font-semibold text-doux">Nom
                <input className={fieldClass} value={room.name} maxLength={190} onChange={(e) => dispatch({ type: 'updateRoom', id: room.id, patch: { name: e.target.value } })} />
              </label>
              <div className="mt-2"><NumberField label="Hauteur sous plafond (mm)" value={room.height} min={1800} max={6000} step={10} onCommit={(n) => dispatch({ type: 'updateRoom', id: room.id, patch: { height: Math.round(n) } })} /></div>
              <label className="mt-2 block text-xs font-semibold text-doux">Pièce du projet liée
                <select className={fieldClass} value={room.roomId ?? ''} onChange={(e) => dispatch({ type: 'updateRoom', id: room.id, patch: { roomId: e.target.value || undefined } })}>
                  <option value="">Aucune</option>
                  {rooms.filter((r) => r.id === room.roomId || !linkedIds.has(r.id)).map((r) => <option key={r.id} value={r.id}>{r.name} ({nf.format(r.length)} × {nf.format(r.width)} m)</option>)}
                </select>
              </label>
              {roomMetrics && (
                <dl className="mt-2 grid grid-cols-2 gap-x-2 text-sm">
                  <dt className="text-doux">Surface au sol</dt><dd className="num text-right">{nf.format(roomMetrics.areaM2)} m²</dd>
                  <dt className="text-doux">Périmètre</dt><dd className="num text-right">{nf.format(roomMetrics.perimeterM)} m</dd>
                  <dt className="text-doux">Volume</dt><dd className="num text-right">{nf.format(roomMetrics.volumeM3)} m³</dd>
                  <dt className="text-doux">Murs, bruts</dt><dd className="num text-right">{nf.format(roomMetrics.wallGrossM2)} m²</dd>
                  <dt className="text-doux">Ouvertures</dt><dd className="num text-right">− {nf.format(roomMetrics.openingsM2)} m²</dd>
                  <dt className="font-semibold">Murs, nets</dt><dd className="num text-right font-semibold">{nf.format(roomMetrics.wallNetM2)} m²</dd>
                </dl>
              )}
              {roomMetrics && roomMetrics.openEdges > 0 && <p className="mt-2 border border-ocre bg-ocre-pale p-2 text-xs">{roomMetrics.openEdges} côté(s) de cette pièce n’ont pas de mur : le métré des murs est incomplet.</p>}
              {projectRoom && room && (() => {
                const xs = room.points.map((p) => p[0]), ys = room.points.map((p) => p[1])
                const a = [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)].sort((x, y) => y - x)
                const b = [projectRoom.length * 1000, projectRoom.width * 1000].sort((x, y) => y - x)
                const differs = room.points.length === 4 && (Math.abs(a[0] - b[0]) > 0.01 * b[0] || Math.abs(a[1] - b[1]) > 0.01 * b[1])
                return differs ? <p className="mt-2 border border-ocre bg-ocre-pale p-2 text-xs">Dimensions du plan : {nf.format(a[0] / 1000)} × {nf.format(a[1] / 1000)} m ; pièce du projet : {nf.format(projectRoom.length)} × {nf.format(projectRoom.width)} m. Le plan sert de référence pour son propre métré ; la pièce du projet n’est pas modifiée.</p> : null
              })()}
              {projectRoom && roomMetrics && Math.abs(projectRoom.length * projectRoom.width - roomMetrics.areaM2) > 0.01 * Math.max(0.01, projectRoom.length * projectRoom.width) && (
                <p className="mt-2 border border-ocre bg-ocre-pale p-2 text-xs">Surface différente de la pièce du projet ({nf.format(roomMetrics.areaM2)} m² sur le plan, {nf.format(Math.round(projectRoom.length * projectRoom.width * 1000) / 1000)} m² saisis). Rien n’est modifié automatiquement.</p>
              )}
              <Button variant="secondary" className="mt-2" onClick={() => dispatch({ type: 'delete', selection: sel })}><Trash2 size={14} aria-hidden /> Supprimer la pièce</Button>
            </section>
          )}

          {/* Métré du niveau */}
          <section className="border border-trait bg-blanc p-3">
            <h3 className="mb-2 text-base">Métré du niveau {level.name}</h3>
            {metrics ? (
              <dl className="grid grid-cols-2 gap-x-2 text-sm">
                <dt className="text-doux">Surface au sol</dt><dd className="num text-right">{nf.format(metrics.totals.areaM2)} m²</dd>
                <dt className="text-doux">Volume</dt><dd className="num text-right">{nf.format(metrics.totals.volumeM3)} m³</dd>
                <dt className="text-doux">Murs, nets</dt><dd className="num text-right">{nf.format(metrics.totals.wallNetM2)} m²</dd>
                <dt className="text-doux">Ouvertures</dt><dd className="num text-right">{nf.format(metrics.totals.openingsM2)} m²</dd>
                <dt className="text-doux">Murs extérieurs</dt><dd className="num text-right">{nf.format(metrics.walls.exteriorLengthM)} m</dd>
                <dt className="text-doux">Murs intérieurs</dt><dd className="num text-right">{nf.format(metrics.walls.interiorLengthM)} m</dd>
                <dt className="text-doux">Portes, fenêtres</dt><dd className="num text-right">{metrics.openings.doors}, {metrics.openings.windows}</dd>
              </dl>
            ) : <p className="text-sm text-doux">Corrigez les erreurs du plan pour voir le métré.</p>}
            <p className="mt-2 text-xs text-doux">Aperçu calculé ici ; le serveur refait le calcul à l’enregistrement et fait foi. Estimation de métré : un plan n’est ni un plan d’exécution ni un dimensionnement de structure.</p>
            {openEdgeRooms.length > 0 && <p className="mt-2 border border-ocre bg-ocre-pale p-2 text-xs">Murs manquants autour de : {openEdgeRooms.map((r) => r.name).join(', ')}.</p>}
          </section>

          {(declared || placed) && (
            <section className="border border-trait bg-blanc p-3 text-sm">
              <h3 className="mb-1 text-base">Ouvertures</h3>
              <p><span className="text-doux">Déclarées dans les pièces du projet :</span> {declared || 'aucune'}</p>
              <p><span className="text-doux">Placées sur le plan :</span> {placed || 'aucune'}</p>
              <p className="mt-1 text-xs text-doux">Les pièces du projet ne disent pas sur quel mur se trouve une ouverture : à vous de les poser (outils Porte et Fenêtre).</p>
            </section>
          )}

          <section className="border border-trait bg-blanc p-3">
            <label className="block text-xs font-semibold text-doux">Note de révision (facultatif)
              <input className={fieldClass} value={note} maxLength={190} onChange={(e) => setNote(e.target.value)} placeholder="Ex. : cloison ajoutée" />
            </label>
          </section>

          <div className="md:col-span-2 xl:col-span-1">
            <PlanQuantities doc={state.doc} level={level} revision={server.revision} dirty={dirty} />
          </div>

          <details className="border border-trait bg-blanc p-3 text-sm">
            <summary className="cursor-pointer font-semibold">Éléments du plan</summary>
            <ul className="mt-2 space-y-1">
              {state.doc.rooms.map((r) => <li key={r.id}><button type="button" className="underline" aria-pressed={sel?.kind === 'room' && sel.id === r.id} onClick={() => dispatch({ type: 'select', selection: { kind: 'room', id: r.id } })}>Pièce : {r.name}</button></li>)}
              {state.doc.walls.map((w) => <li key={w.id}><button type="button" className="underline" aria-pressed={sel?.kind === 'wall' && sel.id === w.id} onClick={() => dispatch({ type: 'select', selection: { kind: 'wall', id: w.id } })}>Mur {w.id} ({formatLength(wallLength(w))})</button></li>)}
              {state.doc.openings.map((o) => <li key={o.id}><button type="button" className="underline" aria-pressed={sel?.kind === 'opening' && sel.id === o.id} onClick={() => dispatch({ type: 'select', selection: { kind: 'opening', id: o.id } })}>{o.label || o.kind} {o.id} ({o.width} mm)</button></li>)}
              {state.doc.rooms.length + state.doc.walls.length + state.doc.openings.length === 0 && <li className="text-doux">Plan vide : choisissez l’outil Mur et cliquez sur le dessin.</li>}
            </ul>
          </details>
        </aside>
      </div>

      {/* Mobile : barre d'enregistrement posée au-dessus de la navigation du bas ; l'espace réservé évite qu'elle cache la fin de la page */}
      <div className="h-16 md:hidden" aria-hidden />
      <div className="fixed inset-x-0 z-20 flex items-center justify-between gap-3 border-t border-encre bg-blanc px-4 py-2 md:hidden print:!hidden" style={{ bottom: 'calc(68px + var(--safe-bottom))' }}>
        <span className="min-w-0 truncate text-sm text-doux" role="status">{dirty ? 'Modifications non enregistrées' : server.exists ? `Enregistré, révision ${server.revision}` : 'Aucun plan enregistré'}</span>
        <Button className="shrink-0" onClick={save} disabled={!dirty || !valid || busy} loading={busy}><Save size={16} aria-hidden /> Enregistrer</Button>
      </div>

      <Modal open={regenOpen} onOpenChange={setRegenOpen} title="Régénérer le plan de départ" description="Le dessin actuel peut être remplacé (annulable avec Ctrl+Z, rien n’est enregistré tant que vous ne cliquez pas sur Enregistrer). Choisissez la disposition :">
        <div className="flex flex-col gap-3">
          <button type="button" onClick={() => regenerate('compact')} className="border border-encre p-3 text-left hover:bg-beton">
            <strong>Couloir central, murs alignés (recommandé)</strong>
            <span className="mt-1 block text-sm text-doux">Un contour rectangulaire, pièces de jour d’un côté, pièces de nuit de l’autre, séparées par un couloir calculé. Portes et fenêtres posées. La surface de chaque pièce est conservée ; ses dimensions sont ajustées pour que les murs s’alignent.</span>
          </button>
          <button type="button" onClick={() => regenerate('exact')} className="border border-trait p-3 text-left hover:bg-beton">
            <strong>Dimensions exactes</strong>
            <span className="mt-1 block text-sm text-doux">Chaque pièce garde ses dimensions saisies (la plus grande à l’horizontale). Le rangement est plus lâche, avec des décrochés, et les ouvertures sont à poser.</span>
          </button>
        </div>
      </Modal>

      <Modal open={historyOpen} onOpenChange={setHistoryOpen} title="Historique du plan" description="Chaque enregistrement est conservé. Restaurer charge l’ancien dessin dans l’éditeur ; il faut ensuite l’enregistrer, ce qui crée une nouvelle révision.">
        {revisions === null ? <p className="text-sm text-doux">Chargement…</p> : revisions.length === 0 ? <p className="text-sm text-doux">Aucune révision : le plan n’a jamais été enregistré.</p> : (
          <ul className="divide-y divide-trait">
            {revisions.map((r) => (
              <li key={r.revision} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span><strong>Révision {r.revision}</strong>, {r.savedOn}, {r.savedBy}{r.note ? <><br /><span className="text-doux">{r.note}</span></> : null}</span>
                <Button variant="secondary" loading={restoring === r.revision} disabled={restoring !== null || r.revision === server.revision} onClick={() => restore(r.revision)}>{r.revision === server.revision ? 'Courante' : 'Restaurer'}</Button>
              </li>
            ))}
          </ul>
        )}
      </Modal>
    </div>
  )
}