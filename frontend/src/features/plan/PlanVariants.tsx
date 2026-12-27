import { useId, useMemo, useState } from 'react'
import { AlertTriangle, Info, OctagonAlert, Sparkles, X } from 'lucide-react'
import { Button } from '../../components/ui'
import { generatePlanCandidates, ROOM_KIND_LABEL, roomKindOf, type GenerationResult, type IssueSeverity, type PlanCandidate } from '../../lib/planGenerator'
import { wallLength, type PlanDocument } from '../../lib/plan'
import type { Room } from '../../types/structure'

const nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })
const fieldClass = 'min-h-touch w-full border border-trait bg-blanc px-2 py-1 text-base sm:text-sm md:min-h-0'

const SEVERITY: Record<IssueSeverity, { label: string; className: string; icon: JSX.Element }> = {
  blocking: { label: 'Bloquant', className: 'text-brique', icon: <OctagonAlert size={14} aria-hidden className="mt-0.5 shrink-0" /> },
  warning: { label: 'À vérifier', className: 'text-ocre', icon: <AlertTriangle size={14} aria-hidden className="mt-0.5 shrink-0" /> },
  info: { label: 'Information', className: 'text-doux', icon: <Info size={14} aria-hidden className="mt-0.5 shrink-0" /> },
}

/** Miniature fidèle d'une variante : même géométrie que l'éditeur (murs, portes, fenêtres), sans texte. */
export function PlanThumb({ doc, label }: { doc: PlanDocument; label: string }) {
  const g = useMemo(() => {
    const xs = doc.walls.flatMap((w) => [w.a[0], w.b[0]])
    const ys = doc.walls.flatMap((w) => [w.a[1], w.b[1]])
    const pad = 400
    const x0 = Math.min(...xs) - pad
    const y0 = Math.min(...ys) - pad
    return { x0, y0, w: Math.max(...xs) - x0 + pad, h: Math.max(...ys) - y0 + pad }
  }, [doc])
  const walls = new Map(doc.walls.map((w) => [w.id, w]))
  return (
    <svg role="img" aria-label={label} viewBox={`${g.x0} ${g.y0} ${g.w} ${g.h}`} className="h-44 w-full border border-trait bg-blanc sm:h-40" preserveAspectRatio="xMidYMid meet">
      {doc.rooms.map((r) => <polygon key={r.id} points={r.points.map((p) => p.join(',')).join(' ')} style={{ fill: 'var(--c-beton)' }} />)}
      {doc.walls.map((w) => <line key={w.id} x1={w.a[0]} y1={w.a[1]} x2={w.b[0]} y2={w.b[1]} strokeWidth={w.thickness} style={{ stroke: w.kind === 'exterior' ? 'var(--c-encre)' : 'var(--c-doux)' }} />)}
      {doc.openings.map((o) => {
        const w = walls.get(o.wallId)
        if (!w) return null
        const len = wallLength(w)
        const ux = (w.b[0] - w.a[0]) / len
        const uy = (w.b[1] - w.a[1]) / len
        const p0 = [w.a[0] + ux * o.offset, w.a[1] + uy * o.offset]
        const p1 = [w.a[0] + ux * (o.offset + o.width), w.a[1] + uy * (o.offset + o.width)]
        return <line key={o.id} x1={p0[0]} y1={p0[1]} x2={p1[0]} y2={p1[1]} strokeWidth={w.thickness * 0.7} style={{ stroke: o.kind === 'window' ? 'var(--c-chantier)' : 'var(--c-blanc)' }} />
      })}
    </svg>
  )
}

function CandidateCard({ c, applied, onApply }: { c: PlanCandidate; applied: boolean; onApply: () => void }) {
  const blocking = c.issues.filter((i) => i.severity === 'blocking')
  const warnings = c.issues.filter((i) => i.severity === 'warning')
  return (
    <article className={`flex flex-col gap-2 border bg-blanc p-3 ${applied ? 'border-encre' : 'border-trait'}`} aria-label={c.label}>
      <PlanThumb doc={c.doc} label={`Aperçu de la ${c.label.toLowerCase()}`} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-display text-lg font-bold">{c.label}</h4>
        {c.valid
          ? <span className="stamp-ok">Note {c.score} / 100</span>
          : <span className="stamp-erreur">Rejetée</span>}
      </div>
      <p className="text-sm text-doux">
        {c.mode === 'couloir' ? 'Couloir central, surfaces gardées' : c.mode === 'compact' ? 'Compacte, murs alignés' : 'Dimensions exactes'} · {nf.format(c.outer.width / 1000)} × {nf.format(c.outer.depth / 1000)} m murs compris · {c.doc.openings.filter((o) => o.kind === 'door').length} porte(s), {c.doc.openings.filter((o) => o.kind === 'window').length} fenêtre(s)
      </p>
      <p className="text-sm">
        {blocking.length > 0 && <span className="font-semibold text-brique">{blocking.length} alerte(s) bloquante(s). </span>}
        {warnings.length > 0 && <span className="font-semibold text-ocre">{warnings.length} à vérifier. </span>}
        {blocking.length === 0 && warnings.length === 0 && <span className="text-riziere">Aucune alerte hors hypothèses.</span>}
      </p>

      {c.criteria.length > 0 && (
        <details className="text-sm">
          <summary className="min-h-touch cursor-pointer py-2 font-semibold md:min-h-0 md:py-0">Pourquoi cette note ?</summary>
          <ul className="mt-2 space-y-2">
            {c.criteria.map((k) => (
              <li key={k.key}>
                <div className="flex justify-between gap-2"><span>{k.label}</span><span className="num shrink-0">{nf.format(k.points)} / {k.weight}</span></div>
                <div className="h-1.5 w-full bg-beton" role="presentation"><div className="h-full bg-encre" style={{ width: `${k.weight === 0 ? 0 : (k.points / k.weight) * 100}%` }} /></div>
                <p className="mt-0.5 text-xs text-doux">{k.note}</p>
              </li>
            ))}
          </ul>
          {!c.valid && <p className="mt-2 text-xs text-doux">Les points ci-dessus sont indicatifs : une variante qui viole une contrainte dure est rejetée, quelle que soit sa note.</p>}
        </details>
      )}

      <details className="text-sm" open={blocking.length > 0}>
        <summary className="min-h-touch cursor-pointer py-2 font-semibold md:min-h-0 md:py-0">Alertes et hypothèses ({c.issues.length})</summary>
        <ul className="mt-2 space-y-1.5">
          {c.issues.map((i, idx) => (
            <li key={idx} className={`flex gap-1.5 ${SEVERITY[i.severity].className}`}>
              {SEVERITY[i.severity].icon}
              <span><span className="font-semibold">{SEVERITY[i.severity].label}</span> <span className="num text-xs">{i.code}</span><br /><span className="text-encre">{i.message}</span></span>
            </li>
          ))}
        </ul>
      </details>

      <Button className="mt-auto" variant={c.valid ? 'primary' : 'secondary'} onClick={onApply} disabled={applied}>
        {applied ? 'Appliquée dans l’éditeur' : c.valid ? 'Appliquer cette variante' : 'Utiliser comme brouillon'}
      </Button>
    </article>
  )
}

interface Props {
  /** Pièces du niveau : la source des variantes. */
  rooms: Room[]
  /** Niveau d'étage déduit du nom du niveau : pas de porte d'entrée sur la façade, accès par l'escalier. */
  upperDefault?: boolean
  /** Emprise hors tout du niveau du dessous (mm) : un étage a normalement la même. */
  lowerEnvelope?: { width: number; depth: number } | null
  onApply: (c: PlanCandidate, engine: string) => void
  onClose: () => void
}

/**
 * Panneau « Variantes » : génère plusieurs plans à partir des pièces du niveau, les contrôle et les classe. Rien n'est
 * modifié dans l'éditeur tant que l'on n'applique pas une variante (et l'application reste annulable avec Ctrl+Z).
 */
export function PlanVariants({ rooms, upperDefault = false, lowerEnvelope = null, onApply, onClose }: Props) {
  const ids = { w: useId(), d: useId(), s: useId() }
  const [width, setWidth] = useState('')
  const [depth, setDepth] = useState('')
  const [side, setSide] = useState<'' | 'N' | 'E' | 'S' | 'W'>('')
  // Dimensions saisies intangibles par défaut : le mode compact (surfaces conservées, côtés ajustés) demande un accord explicite.
  const [keepDims, setKeepDims] = useState(true)
  const [upper, setUpper] = useState(upperDefault)
  const [fill, setFill] = useState(false)
  const mTxt = (mm: number) => (mm / 1000).toFixed(3).replace(/0+$/, '').replace(/\.$/, '').replace('.', ',')
  const [result, setResult] = useState<GenerationResult | null>(null)
  const [appliedId, setAppliedId] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)

  const program = useMemo(() => {
    const counts = new Map<string, number>()
    for (const r of rooms) { const k = ROOM_KIND_LABEL[roomKindOf(r.name)]; counts.set(k, (counts.get(k) ?? 0) + 1) }
    return [...counts.entries()].map(([k, n]) => `${n} ${k}`).join(', ')
  }, [rooms])

  function generate() {
    const parse = (s: string): number | null => (s.trim() === '' ? null : Number(s.replace(',', '.')))
    const w = parse(width)
    const d = parse(depth)
    if ((w === null) !== (d === null)) { setFormError('Renseignez la largeur ET la profondeur de l’emprise, ou laissez les deux vides.'); return }
    if (w !== null && d !== null && (!Number.isFinite(w) || !Number.isFinite(d) || w < 3 || d < 3 || w > 150 || d > 150)) { setFormError('Emprise : entre 3 et 150 m de chaque côté.'); return }
    setFormError(null)
    setAppliedId(null)
    setResult(generatePlanCandidates(
      rooms.map((r) => ({ id: r.id, name: r.name, length: r.length, width: r.width, height: r.height })),
      { envelope: w !== null && d !== null ? { width: Math.round(w * 1000), depth: Math.round(d * 1000) } : null, entrySide: side === '' ? null : side, keepDimensions: keepDims, upperLevel: upper, fillEnvelope: fill && w !== null && d !== null },
    ))
  }

  const validCount = result?.candidates.filter((c) => c.valid).length ?? 0

  return (
    <section className="border border-encre bg-blanc p-3 sm:p-4" aria-labelledby="variants-title">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 id="variants-title" className="flex items-center gap-2 text-xl"><Sparkles size={18} aria-hidden /> Variantes de plan</h3>
          <p className="mt-1 max-w-prose text-sm text-doux">
            Le moteur range les {rooms.length} pièce(s) du niveau{program ? ` (${program})` : ''} de plusieurs façons, relie les pièces par des portes, pose les fenêtres sur les façades libres, rejette toute variante qui viole une contrainte dure et note les autres sur 100. C’est une aide à la conception : <strong className="font-semibold text-encre">pas un plan d’exécution</strong>.
          </p>
        </div>
        <Button variant="quiet" className="-mr-2 shrink-0 px-0 min-w-touch" onClick={onClose} aria-label="Fermer les variantes"><X size={18} aria-hidden /></Button>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
        <div>
          <label htmlFor={ids.w} className="block text-xs font-semibold text-doux">Emprise max. : largeur (m, facultatif)</label>
          <input id={ids.w} className={fieldClass} inputMode="decimal" value={width} onChange={(e) => setWidth(e.target.value)} placeholder="Ex. 12,2" />
        </div>
        <div>
          <label htmlFor={ids.d} className="block text-xs font-semibold text-doux">Emprise max. : profondeur (m, facultatif)</label>
          <input id={ids.d} className={fieldClass} inputMode="decimal" value={depth} onChange={(e) => setDepth(e.target.value)} placeholder="Ex. 7,2" />
        </div>
        <div>
          <label htmlFor={ids.s} className="block text-xs font-semibold text-doux">Façade de l’entrée (nord en haut)</label>
          <select id={ids.s} className={fieldClass} value={side} onChange={(e) => setSide(e.target.value as typeof side)}>
            <option value="">Automatique</option><option value="N">Nord (haut du plan)</option><option value="E">Est (droite)</option><option value="S">Sud (bas)</option><option value="W">Ouest (gauche)</option>
          </select>
        </div>
        <Button onClick={generate} disabled={rooms.length === 0}><Sparkles size={16} aria-hidden /> {result ? 'Générer à nouveau' : 'Générer des variantes'}</Button>
      </div>
      {lowerEnvelope && (
        <p className="mt-2 text-sm">
          Niveau du dessous : <strong>{mTxt(lowerEnvelope.width)} × {mTxt(lowerEnvelope.depth)} m</strong> hors tout.{' '}
          <button type="button" className="inline-flex min-h-touch items-center px-1 font-semibold underline md:min-h-0" onClick={() => { setWidth(mTxt(lowerEnvelope.width)); setDepth(mTxt(lowerEnvelope.depth)); setFill(true); setKeepDims(false) }}>
            Reprendre cette emprise et la remplir
          </button>
        </p>
      )}
      <label className="mt-2 flex min-h-touch items-start gap-2 text-sm md:min-h-0">
        <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0" checked={fill} disabled={keepDims || width.trim() === '' || depth.trim() === ''} onChange={(e) => setFill(e.target.checked)} />
        <span><strong className="font-semibold">Remplir exactement l’emprise.</strong> Les surfaces de toutes les pièces sont agrandies de façon homogène pour que le plan fasse exactement la taille indiquée (utile pour un étage aligné sur le rez-de-chaussée). Demande l’emprise et le décochage de « Conserver exactement mes dimensions ».</span>
      </label>
      <label className="mt-3 flex min-h-touch items-start gap-2 text-sm md:min-h-0">
        <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0" checked={keepDims} onChange={(e) => setKeepDims(e.target.checked)} />
        <span><strong className="font-semibold">Conserver exactement mes dimensions.</strong> Décochez pour autoriser les variantes à <strong className="font-semibold">couloir central</strong> et les variantes compactes : les surfaces sont gardées mais les côtés sont ajustés, et la variante dit lesquels. Le couloir est alors calculé par le moteur.</span>
      </label>
      <label className="mt-2 flex min-h-touch items-start gap-2 text-sm md:min-h-0">
        <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0" checked={upper} onChange={(e) => setUpper(e.target.checked)} />
        <span><strong className="font-semibold">Niveau d’étage.</strong> Pas de porte d’entrée sur la façade : on y accède par l’escalier, qui arrive dans la circulation (l’escalier n’est pas modélisé).</span>
      </label>
      {formError && <p role="alert" className="mt-2 text-sm font-medium text-brique">{formError}</p>}

      {result && (
        <div className="mt-4" aria-live="polite">
          {result.diagnostics.length > 0 && (
            <div role="alert" className="mb-3 space-y-1 border border-brique bg-brique-pale p-3 text-sm text-brique">
              {result.diagnostics.map((d) => <p key={d}>{d}</p>)}
            </div>
          )}
          {keepDims && result.candidates.length > 0 && Math.max(0, ...result.candidates.filter((c) => c.valid).map((c) => c.score)) < 70 && (
            <p className="mb-3 border border-trait bg-beton p-3 text-sm">Avec vos dimensions exactes, les pièces laissent des vides entre elles. Décochez « Conserver exactement mes dimensions » puis régénérez pour essayer les plans à couloir central, plus compacts.</p>
          )}
          {result.candidates.length === 0 ? (
            <p className="border border-brique bg-brique-pale p-3 text-sm text-brique">Aucune variante : aucune pièce n’a de dimensions valides (1 m au moins de chaque côté).</p>
          ) : (
            <>
              <p className="text-sm">
                {validCount > 0
                  ? <><strong>{validCount} variante(s) valide(s)</strong>, de la mieux notée à la moins bien notée{result.candidates.length > validCount ? ` ; ${result.candidates.length - validCount} rejetée(s) à la fin, avec la raison` : ''}.</>
                  : <strong className="text-brique">Aucune variante ne respecte toutes les contraintes dures : lisez les alertes ci-dessous. Le programme est peut-être trop serré pour l’emprise ou la façade demandée.</strong>}
                {result.skipped.length > 0 && ` Non reprises (dimensions manquantes) : ${result.skipped.join(', ')}.`}
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
                {result.candidates.map((c) => (
                  <CandidateCard key={c.id} c={c} applied={appliedId === c.id} onApply={() => { setAppliedId(c.id); onApply(c, result.engine) }} />
                ))}
              </div>
              <details className="mt-3 border border-trait p-3 text-sm">
                <summary className="min-h-touch cursor-pointer py-2 font-semibold md:min-h-0 md:py-0">Hypothèses retenues (moteur {result.engine})</summary>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-doux">{result.hypotheses.map((h) => <li key={h}>{h}</li>)}</ul>
              </details>
            </>
          )}
        </div>
      )}
    </section>
  )
}