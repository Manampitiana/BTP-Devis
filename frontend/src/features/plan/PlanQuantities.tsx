import { useEffect, useMemo, useState } from 'react'
import { Calculator } from 'lucide-react'
import { Alert, Button } from '../../components/ui'
import { useAuth } from '../../contexts/AuthContext'
import { errorMessage } from '../../lib/errors'
import type { PlanDocument } from '../../lib/plan'
import { sendQuantitiesToMetre } from '../../lib/planMetreSync'
import { suggestAll, workMismatch } from '../../lib/planWorkSuggestions'
import { isUpperLevel } from '../../lib/planStart'
import { planTakeoff, QUANTITY_GROUP_LABEL, type QuantityGroup, type QuantityLine, type QuantityUnit } from '../../lib/planQuantities'
import { UNITS } from '../../lib/units'
import { metreService } from '../../services/metre'
import { worksService } from '../../services/works'
import type { Level } from '../../types/structure'
import type { WorkItem } from '../../types/works'

const nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 })
const UNIT_LABEL: Record<QuantityUnit, string> = { m: UNITS.m.symbol, m2: UNITS.m2.symbol, m3: UNITS.m3.symbol, u: UNITS.u.symbol }
const GROUPS: QuantityGroup[] = ['sols', 'murs', 'finitions', 'menuiseries', 'structure']
const storageKey = (levelId: string) => `plan-quantites:${levelId}`

interface Props {
  doc: PlanDocument
  level: Level
  /** Révision enregistrée du plan : les quantités envoyées sont celles du plan enregistré. */
  revision: number
  dirty: boolean
}

/**
 * Quantités du plan et envoi vers le métré du projet. L'utilisateur choisit l'ouvrage (de même unité) de chaque ligne ; l'envoi
 * crée ou met à jour la ligne de métré (saisie manuelle, en brouillon : à contrôler), sans jamais la doubler.
 */
export function PlanQuantities({ doc, level, revision, dirty }: Props) {
  const { can } = useAuth()
  const canWrite = can('creer', 'metre') && can('modifier', 'metre')
  const takeoff = useMemo(() => planTakeoff(doc, { upper: isUpperLevel(level.name) }), [doc, level.name])
  const [open, setOpen] = useState(false)
  const [works, setWorks] = useState<WorkItem[] | null>(null)
  const [map, setMap] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  // Lignes dont l'ouvrage a été proposé par l'appli (pas encore confirmé par un choix) et lignes que l'utilisateur a volontairement laissées vides.
  const [suggested, setSuggested] = useState<Set<string>>(new Set())
  const [declined, setDeclined] = useState<Set<string>>(new Set())
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    try { setMap(JSON.parse(window.localStorage.getItem(storageKey(level.id)) ?? '{}') as Record<string, string>) } catch { setMap({}) }
  }, [level.id])

  useEffect(() => {
    if (!open || works !== null) return
    worksService.listItems().then(setWorks).catch((e: unknown) => setError(errorMessage(e, 'Les ouvrages n’ont pas pu être chargés.')))
  }, [open, works])

  // Propose un ouvrage pour chaque ligne encore sans choix (jamais écrasé, jamais proposé de nouveau si l'utilisateur l'a retiré).
  useEffect(() => {
    if (works === null) return
    const add: Record<string, string> = {}
    for (const [key, w] of suggestAll(takeoff.lines, works)) if (!map[key] && !declined.has(key)) add[key] = w.id
    if (Object.keys(add).length === 0) return
    setMap((m) => ({ ...add, ...m }))
    setSuggested((cur) => new Set([...cur, ...Object.keys(add)]))
  }, [works, takeoff.lines, map, declined])

  const choose = (key: string, workId: string) => {
    setSuggested((cur) => { const n = new Set(cur); n.delete(key); return n })
    setDeclined((cur) => { const n = new Set(cur); if (workId === '') n.add(key); else n.delete(key); return n })
    const next = { ...map, [key]: workId }
    if (workId === '') delete next[key]
    setMap(next)
    try { window.localStorage.setItem(storageKey(level.id), JSON.stringify(next)) } catch { /* mémoire du choix facultative */ }
  }

  const chosen = takeoff.lines.filter((l) => map[l.key])
  const worksFor = (l: QuantityLine) => (works ?? []).filter((w) => w.unit === l.unit)

  async function send() {
    setBusy(true); setError(null); setMessage(null)
    try {
      const { created, updated } = await sendQuantitiesToMetre(
        metreService,
        chosen,
        (line) => (works ?? []).find((w) => w.id === map[line.key]),
        { projectId: level.projectId, levelId: level.id, levelName: level.name, revision },
      )
      setMessage(`${created} ligne(s) créée(s), ${updated} mise(s) à jour dans le métré du projet. Elles sont en brouillon : à contrôler et valider dans le Métré.`)
    } catch (e) {
      setError(errorMessage(e, 'L’envoi vers le métré a échoué. Rien n’est perdu : vous pouvez réessayer.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="border border-trait bg-blanc p-4" aria-labelledby="qty-title">
      <button type="button" className="flex min-h-touch w-full items-center justify-between gap-2 text-left md:min-h-0" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <h3 id="qty-title" className="flex items-center gap-2 text-lg"><Calculator size={16} aria-hidden /> Quantités du plan</h3>
        <span className="text-sm text-doux">{takeoff.lines.length} ligne(s) {open ? '▴' : '▾'}</span>
      </button>

      {open && (
        <div className="mt-3 space-y-3">
          <p className="text-sm text-doux">Quantités nettes tirées du plan affiché. L’appli propose un ouvrage de même unité quand le nom correspond (« suggéré ») ; vérifiez-le, changez-le ou retirez-le. Les pertes sont ajoutées par la recette de l’ouvrage, au devis.</p>
          {takeoff.lines.length === 0 && <p className="text-sm">Dessinez des murs et des pièces pour obtenir des quantités.</p>}

          {GROUPS.map((g) => {
            const lines = takeoff.lines.filter((l) => l.group === g)
            if (lines.length === 0) return null
            return (
              <div key={g}>
                <h4 className="text-sm font-semibold">{QUANTITY_GROUP_LABEL[g]}</h4>
                <ul className="mt-1 divide-y divide-trait border-y border-trait">
                  {lines.map((l) => (
                    <li key={l.key} className="grid gap-1 py-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium">{l.label}</p>
                        <p className="text-xs text-doux">{l.basis}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                        <span className="num whitespace-nowrap text-sm font-semibold">{nf.format(l.quantity)} {UNIT_LABEL[l.unit]}</span>
                        {suggested.has(l.key) && <span className="text-xs text-doux">suggéré</span>}
                        <select aria-label={`Ouvrage pour ${l.label}`} className="min-h-touch max-w-full border border-trait bg-blanc px-2 py-1 text-sm md:min-h-0 sm:max-w-[16rem]" value={map[l.key] ?? ''} disabled={!canWrite || works === null} onChange={(e) => choose(l.key, e.target.value)}>
                          <option value="">{works === null ? 'Chargement…' : worksFor(l).length === 0 ? `Aucun ouvrage en ${UNIT_LABEL[l.unit]}` : 'Ne pas envoyer'}</option>
                          {worksFor(l).map((w) => <option key={w.id} value={w.id}>{w.code} · {w.name}</option>)}
                        </select>
                      </div>
                      {(() => {
                        const w = map[l.key] ? (works ?? []).find((x) => x.id === map[l.key]) : undefined
                        const hint = w ? workMismatch(l, w) : null
                        return hint ? <p role="alert" className="text-xs font-medium text-brique sm:col-span-2">{hint}</p> : null
                      })()}
                    </li>
                  ))}
                </ul>
              </div>
            )
          })}

          <details className="text-sm">
            <summary className="min-h-touch cursor-pointer py-2 font-semibold md:min-h-0 md:py-0">Hypothèses</summary>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-doux">{takeoff.assumptions.map((a) => <li key={a}>{a}</li>)}</ul>
          </details>

          {!canWrite && <p className="text-sm text-doux">Votre rôle ne permet pas d’écrire dans le métré : les quantités sont consultables seulement.</p>}
          {dirty && <Alert tone="verif">Le plan a des modifications non enregistrées : enregistrez-le avant d’envoyer les quantités au métré, pour que métré et plan restent identiques.</Alert>}
          {error && <p role="alert" className="text-sm font-medium text-brique">{error}</p>}
          {message && <p role="status" className="text-sm font-medium text-riziere">{message}</p>}
          <Button onClick={send} disabled={!canWrite || dirty || busy || chosen.length === 0} loading={busy}>Envoyer {chosen.length > 0 ? `${chosen.length} ligne(s) ` : ''}au métré</Button>
        </div>
      )}
    </section>
  )
}