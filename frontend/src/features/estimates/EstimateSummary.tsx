import { useState, type ReactNode } from 'react'
import { MoneyCell } from '../../components/data'
import { Field, Panel, Textarea } from '../../components/ui'
import { formatDate } from '../../lib/dates'
import type { Totals } from '../../lib/money'
import { parseQty } from '../../lib/units'
import type { EstimateVersion } from '../../types/estimate'
import { COST_CATEGORY_LABEL } from './schema'

interface EstimateSummaryProps {
  draft: EstimateVersion
  totals: Totals
  editable: boolean
  onChange: (patch: Partial<EstimateVersion>) => void
}

/** Champ de taux : garde la saisie brute, ne remonte que les valeurs valides (0 à 100). */
function PercentField({ label, value, onCommit }: { label: string; value: number; onCommit: (n: number) => void }) {
  const [text, setText] = useState(String(value).replace('.', ','))
  const [error, setError] = useState<string>()
  return (
    <Field
      label={label}
      suffix="%"
      numeric
      value={text}
      error={error}
      onChange={(e) => {
        setText(e.target.value)
        const r = parseQty(e.target.value)
        if (!r.ok || r.value > 100) setError('Taux entre 0 et 100')
        else {
          setError(undefined)
          onCommit(r.value)
        }
      }}
    />
  )
}

const Row = ({ label, children, strong = false }: { label: string; children: ReactNode; strong?: boolean }) => (
  <div className={`flex items-baseline justify-between gap-4 py-1.5 text-sm ${strong ? 'font-semibold' : ''}`}>
    <dt className={strong ? '' : 'text-doux'}>{label}</dt>
    <dd>{children}</dd>
  </div>
)

export function EstimateSummary({ draft, totals, editable, onChange }: EstimateSummaryProps) {
  const set = (key: keyof EstimateVersion['params']) => (n: number) => onChange({ params: { ...draft.params, [key]: n } })

  return (
    <Panel as="section" cote className="p-5">
      <h2 className="mb-3 text-xl">Récapitulatif</h2>

      <dl className="divide-y divide-trait">
        <div className="pb-2">
          {(Object.keys(totals.byCategory) as Array<keyof typeof totals.byCategory>)
            .filter((k) => totals.byCategory[k] !== 0)
            .map((k) => (
              <Row key={k} label={COST_CATEGORY_LABEL[k]}>
                <MoneyCell value={totals.byCategory[k]} />
              </Row>
            ))}
        </div>
        <Row label="Coût direct" strong>
          <MoneyCell value={totals.directCost} strong />
        </Row>
        <Row label={`Frais indirects (${draft.params.overheadPct} %)`}>
          <MoneyCell value={totals.overhead} />
        </Row>
        <Row label={`Remise (${draft.params.discountPct} %)`}>
          <MoneyCell value={-totals.discount} />
        </Row>
        <Row label="Sous-total après remise">
          <MoneyCell value={totals.subtotalAfterDiscount} />
        </Row>
        <Row label={`Taxe (${draft.params.taxPct} %)`}>
          <MoneyCell value={totals.tax} />
        </Row>
        <div className="flex items-baseline justify-between gap-4 border-t-2 border-encre pt-3">
          <dt className="font-semibold">Total à payer</dt>
          <dd className="num text-xl font-semibold">
            <MoneyCell value={totals.total} strong />
          </dd>
        </div>
      </dl>

      <div className="mt-6 space-y-4 border-t border-trait pt-4">
        <h3 className="text-base">Taux et conditions</h3>
        {editable ? (
          <>
            <div className="grid grid-cols-1 gap-3 xs:grid-cols-3">
              <PercentField label="Frais" value={draft.params.overheadPct} onCommit={set('overheadPct')} />
              <PercentField label="Remise" value={draft.params.discountPct} onCommit={set('discountPct')} />
              <PercentField label="Taxe" value={draft.params.taxPct} onCommit={set('taxPct')} />
            </div>
            <p className="field-hint">Aucun taux n’est imposé : ils viennent de votre organisation.</p>
            <Field label="Valable jusqu’au" type="date" value={draft.validUntil ?? ''} onChange={(e) => onChange({ validUntil: e.target.value || undefined })} />
            <Textarea label="Modalités de paiement" value={draft.paymentTerms ?? ''} onChange={(e) => onChange({ paymentTerms: e.target.value || undefined })} />
            <Textarea label="Exclusions et réserves" value={draft.exclusions ?? ''} onChange={(e) => onChange({ exclusions: e.target.value || undefined })} />
          </>
        ) : (
          <dl className="divide-y divide-trait text-sm">
            <Row label="Valable jusqu’au">{draft.validUntil ? formatDate(draft.validUntil) : '—'}</Row>
            <div className="py-2">
              <dt className="text-doux">Modalités de paiement</dt>
              <dd className="mt-1">{draft.paymentTerms ?? '—'}</dd>
            </div>
            <div className="py-2">
              <dt className="text-doux">Exclusions et réserves</dt>
              <dd className="mt-1">{draft.exclusions ?? '—'}</dd>
            </div>
          </dl>
        )}
      </div>
    </Panel>
  )
}