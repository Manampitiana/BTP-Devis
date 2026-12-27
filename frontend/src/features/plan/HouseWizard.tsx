import { useId, useMemo, useState } from 'react'
import { Home, X } from 'lucide-react'
import { Button } from '../../components/ui'
import { generateHousePlans, STAIR_DEPTH, STAIR_WIDTH, type HousePair, type HouseResult } from '../../lib/planHouse'
import { isUpperLevel } from '../../lib/planStart'
import type { PlanDocument } from '../../lib/plan'
import type { Level, Room } from '../../types/structure'
import { PlanThumb } from './PlanVariants'

const nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })
const m2 = (rooms: Room[]) => rooms.reduce((s, r) => s + r.length * r.width, 0)
const fieldClass = 'min-h-touch w-full border border-trait bg-blanc px-2 py-1 text-base sm:text-sm md:min-h-0'

interface Props {
  levels: Level[]
  rooms: Room[]
  currentLevel: Level
  /** Remplace le dessin du niveau affiché dans l'éditeur (rien n'est enregistré). */
  onApplyCurrent: (doc: PlanDocument, note: string) => void
  /** Enregistre le plan d'un AUTRE niveau (son éditeur n'est pas ouvert). */
  onSaveOther: (level: Level, doc: PlanDocument, note: string) => Promise<void>
  onClose: () => void
}

function ScaleNote({ label, k }: { label: string; k: number }) {
  const pct = Math.round((k - 1) * 100)
  const strong = Math.abs(k - 1) > 0.25
  return (
    <li className={strong ? 'font-semibold text-ocre' : 'text-doux'}>
      {label} : surfaces {pct === 0 ? 'inchangées' : `${pct > 0 ? '+' : ''}${pct} %`}
      {strong && (pct > 0 ? ' : ajoutez des pièces à ce niveau pour limiter l’agrandissement.' : ' : les pièces sont réduites, vérifiez les dimensions.')}
    </li>
  )
}

/**
 * Maison R+1 coordonnée : génère le rez-de-chaussée ET l'étage ensemble (même emprise, même couloir, même cage d'escalier, fenêtres
 * alignées, balcon). Appliquer remplace le dessin du niveau affiché (annulable, non enregistré) et ENREGISTRE le plan de l'autre
 * niveau, après confirmation ; l'Historique permet de revenir en arrière.
 */
export function HouseWizard({ levels, rooms, currentLevel, onApplyCurrent, onSaveOther, onClose }: Props) {
  const ids = { g: useId(), u: useId() }
  const sorted = useMemo(() => [...levels].sort((a, b) => a.order - b.order), [levels])
  const withRooms = sorted.filter((l) => rooms.some((r) => r.levelId === l.id))
  const defaultGround = withRooms.find((l) => !isUpperLevel(l.name)) ?? withRooms[0]
  const defaultUpper = withRooms.find((l) => l.id !== defaultGround?.id && isUpperLevel(l.name)) ?? withRooms.find((l) => l.id !== defaultGround?.id)
  const [groundId, setGroundId] = useState(defaultGround?.id ?? '')
  const [upperId, setUpperId] = useState(defaultUpper?.id ?? '')
  const [balcony, setBalcony] = useState(true)
  const [result, setResult] = useState<HouseResult | null>(null)
  const [applied, setApplied] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const gRooms = rooms.filter((r) => r.levelId === groundId)
  const uRooms = rooms.filter((r) => r.levelId === upperId)
  const gArea = m2(gRooms), uArea = m2(uRooms)
  const ratio = gArea > 0 && uArea > 0 ? Math.max(gArea, uArea) / Math.min(gArea, uArea) : 1
  const same = groundId === upperId
  const src = (list: Room[]) => list.map((r) => ({ id: r.id, name: r.name, length: r.length, width: r.width, height: r.height }))

  function generate() {
    setMessage(null); setError(null); setApplied(null)
    setResult(generateHousePlans(src(gRooms), src(uRooms), { balcony }))
  }

  async function apply(pair: HousePair) {
    const ground = levels.find((l) => l.id === groundId)!, upper = levels.find((l) => l.id === upperId)!
    const others = [{ level: ground, doc: pair.ground.doc }, { level: upper, doc: pair.upper.doc }].filter((x) => x.level.id !== currentLevel.id)
    const note = `${pair.label} (note ${pair.score}/100), maison coordonnée, moteur ${pair.ground.engine}`
    if (others.length > 0 && !window.confirm(`Le plan de « ${others.map((o) => o.level.name).join(' » et « ')} » sera REMPLACÉ et ENREGISTRÉ tout de suite (nouvelle révision). L’ancien plan reste dans l’Historique du niveau. Continuer ?`)) return
    setBusy(true); setError(null); setMessage(null)
    try {
      for (const o of others) await onSaveOther(o.level, o.doc, note)
      const mine = [{ level: ground, doc: pair.ground.doc }, { level: upper, doc: pair.upper.doc }].find((x) => x.level.id === currentLevel.id)
      if (mine) onApplyCurrent(mine.doc, note)
      setApplied(pair.id)
      setMessage(`${pair.label} appliquée. ${others.length > 0 ? `Plan de « ${others.map((o) => o.level.name).join(' », « ')} » enregistré. ` : ''}${mine ? 'Le dessin affiché est remplacé : cliquez sur Enregistrer pour le conserver.' : ''}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'L’enregistrement du plan de l’autre niveau a échoué. Rien n’a été changé dans l’éditeur.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="border border-encre bg-blanc p-3 sm:p-4" aria-labelledby="house-title">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 id="house-title" className="flex items-center gap-2 text-xl"><Home size={18} aria-hidden /> Maison R+1 coordonnée</h3>
          <p className="mt-1 max-w-prose text-sm text-doux">
            Conçoit le rez-de-chaussée et l’étage <strong className="font-semibold text-encre">ensemble</strong> : même emprise, même couloir, même cage d’escalier en U ({nf.format(STAIR_WIDTH / 1000)} × {nf.format(STAIR_DEPTH / 1000)} m) aux mêmes coordonnées, fenêtres alignées, terrasse en balcon. Les surfaces saisies sont ajustées pour que les deux niveaux aient la même emprise. Aide à la conception : <strong className="font-semibold text-encre">pas un plan d’exécution</strong>.
          </p>
        </div>
        <Button variant="quiet" className="-mr-2 shrink-0 px-0 min-w-touch" onClick={onClose} aria-label="Fermer la maison coordonnée"><X size={18} aria-hidden /></Button>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
        <div>
          <label htmlFor={ids.g} className="block text-xs font-semibold text-doux">Rez-de-chaussée</label>
          <select id={ids.g} className={fieldClass} value={groundId} onChange={(e) => { setGroundId(e.target.value); setResult(null) }}>
            {withRooms.map((l) => <option key={l.id} value={l.id}>{l.name} ({nf.format(m2(rooms.filter((r) => r.levelId === l.id)))} m²)</option>)}
          </select>
        </div>
        <div>
          <label htmlFor={ids.u} className="block text-xs font-semibold text-doux">Étage</label>
          <select id={ids.u} className={fieldClass} value={upperId} onChange={(e) => { setUpperId(e.target.value); setResult(null) }}>
            {withRooms.map((l) => <option key={l.id} value={l.id}>{l.name} ({nf.format(m2(rooms.filter((r) => r.levelId === l.id)))} m²)</option>)}
          </select>
        </div>
        <label className="flex min-h-touch items-start gap-2 text-sm md:min-h-0">
          <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0" checked={balcony} onChange={(e) => { setBalcony(e.target.checked); setResult(null) }} />
          <span><strong className="font-semibold">Terrasse en balcon.</strong> En saillie sur la façade sud (sinon la terrasse n’est pas reprise).</span>
        </label>
        <Button onClick={generate} disabled={same || gRooms.length === 0 || uRooms.length === 0}><Home size={16} aria-hidden /> {result ? 'Générer à nouveau' : 'Générer la maison'}</Button>
      </div>
      {same && <p role="alert" className="mt-2 text-sm font-medium text-brique">Choisissez deux niveaux différents.</p>}
      {!same && ratio > 1.4 && (
        <p className="mt-2 border border-ocre bg-beton p-3 text-sm">
          Le rez-de-chaussée fait {nf.format(gArea)} m² et l’étage {nf.format(uArea)} m² : avec la même emprise, le plus petit niveau sera agrandi d’environ {Math.round((ratio - 1) * 100 / 2)} à {Math.round((ratio - 1) * 100)} %. Ajoutez des pièces au plus petit niveau pour limiter cet agrandissement.
        </p>
      )}

      {result && (
        <div className="mt-4" aria-live="polite">
          {result.pairs.length === 0 ? (
            <div role="alert" className="space-y-1 border border-brique bg-brique-pale p-3 text-sm text-brique">{result.diagnostics.map((d) => <p key={d}>{d}</p>)}</div>
          ) : (
            <>
              <p className="text-sm"><strong>{result.pairs.length} maison(s) valide(s)</strong>, de la mieux notée à la moins bien notée : chaque couple a ses deux niveaux valides.</p>
              <div className="mt-3 grid gap-3 xl:grid-cols-2">
                {result.pairs.map((p) => (
                  <article key={p.id} className={`flex flex-col gap-2 border bg-blanc p-3 ${applied === p.id ? 'border-encre' : 'border-trait'}`} aria-label={p.label}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="font-display text-lg font-bold">{p.label}</h4>
                      <span className="stamp-ok">Note {p.score} / 100</span>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <figure><PlanThumb doc={p.ground.doc} label={`Rez-de-chaussée de ${p.label}`} /><figcaption className="text-xs text-doux">Rez-de-chaussée · {p.ground.score}/100</figcaption></figure>
                      <figure><PlanThumb doc={p.upper.doc} label={`Étage de ${p.label}`} /><figcaption className="text-xs text-doux">Étage · {p.upper.score}/100</figcaption></figure>
                    </div>
                    <p className="text-sm text-doux">Emprise commune {nf.format(p.footprint.width / 1000)} × {nf.format(p.footprint.depth / 1000)} m hors tout · fenêtres alignées {Math.round(p.alignment * 100)} %</p>
                    <ul className="space-y-0.5 text-sm"><ScaleNote label="Rez-de-chaussée" k={p.scale.ground} /><ScaleNote label="Étage" k={p.scale.upper} /></ul>
                    <details className="text-sm">
                      <summary className="min-h-touch cursor-pointer py-2 font-semibold md:min-h-0 md:py-0">Alertes ({p.ground.issues.length + p.upper.issues.length})</summary>
                      <ul className="mt-2 space-y-1.5">
                        {[...p.ground.issues.map((i) => ({ ...i, level: 'RDC' })), ...p.upper.issues.map((i) => ({ ...i, level: 'Étage' }))].map((i, idx) => (
                          <li key={idx} className={i.severity === 'info' ? 'text-doux' : i.severity === 'warning' ? 'text-ocre' : 'text-brique'}><span className="font-semibold">{i.level}</span> <span className="num text-xs">{i.code}</span><br /><span className="text-encre">{i.message}</span></li>
                        ))}
                      </ul>
                    </details>
                    <Button className="mt-auto" onClick={() => void apply(p)} disabled={busy || applied === p.id} loading={busy && applied !== p.id}>
                      {applied === p.id ? 'Appliquée aux deux niveaux' : 'Appliquer aux deux niveaux'}
                    </Button>
                  </article>
                ))}
              </div>
              <details className="mt-3 border border-trait p-3 text-sm">
                <summary className="min-h-touch cursor-pointer py-2 font-semibold md:min-h-0 md:py-0">Hypothèses retenues (moteur {result.engine})</summary>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-doux">{result.hypotheses.map((h) => <li key={h}>{h}</li>)}</ul>
              </details>
            </>
          )}
          {error && <p role="alert" className="mt-3 text-sm font-medium text-brique">{error}</p>}
          {message && <p role="status" className="mt-3 text-sm font-medium text-riziere">{message}</p>}
        </div>
      )}
    </section>
  )
}