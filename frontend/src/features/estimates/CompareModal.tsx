import { useState } from 'react'
import { Modal, Select } from '../../components/ui'
import { compareVersions } from '../../lib/compareVersions'
import { formatAr } from '../../lib/money'
import type { EstimateLine, EstimateVersion } from '../../types/estimate'

const LABEL = { ajoutee: 'Ajoutée', retiree: 'Retirée', modifiee: 'Modifiée' }

const signed = (n: number) => `${n > 0 ? '+' : ''}${formatAr(n)}`
const describe = (l: EstimateLine) => `${String(l.quantity).replace('.', ',')} × ${formatAr(l.unitPrice)}`

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  versions: EstimateVersion[]
  /** Version affichée dans l'éditeur. */
  currentId: string
}

export function CompareModal({ open, onOpenChange, versions, currentId }: Props) {
  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Comparer deux versions">
      {open && <Comparison versions={versions} currentId={currentId} />}
    </Modal>
  )
}

function Comparison({ versions, currentId }: Pick<Props, 'versions' | 'currentId'>) {
  const current = versions.find((v) => v.id === currentId) ?? versions[versions.length - 1]
  const previous = versions.find((v) => v.number === current.number - 1) ?? versions.find((v) => v.id !== current.id) ?? current
  const [fromId, setFrom] = useState(previous.id)
  const [toId, setTo] = useState(current.id)
  const before = versions.find((v) => v.id === fromId) ?? previous
  const after = versions.find((v) => v.id === toId) ?? current
  const { changes, rates, totalBefore, totalAfter, totalDelta } = compareVersions(before, after)
  const options = versions.map((v) => ({ value: v.id, label: `Version ${v.number}` }))

  return (
    <div className="space-y-4 text-left">
      <div className="grid gap-3 sm:grid-cols-2">
        <Select label="Ancienne" value={fromId} onValueChange={setFrom} options={options} />
        <Select label="Nouvelle" value={toId} onValueChange={setTo} options={options} />
      </div>
      <p className="text-sm">
        Total : {formatAr(totalBefore)} → <span className="font-semibold">{formatAr(totalAfter)}</span> ({signed(totalDelta)})
      </p>
      {rates.map((r) => (
        <p key={r.label} className="text-sm">
          {r.label} : {r.before} % → {r.after} %
        </p>
      ))}
      {changes.length === 0 ? (
        <p className="text-sm text-doux">Aucune ligne ajoutée, retirée ou modifiée.</p>
      ) : (
        <ul className="divide-y divide-trait">
          {changes.map((c, i) => (
            <li key={i} className="py-3 text-sm">
              <p className="font-medium">
                {LABEL[c.kind]} : {c.designation}
              </p>
              <p className="text-xs text-doux">{c.lot}</p>
              <p className="num">
                {c.before && describe(c.before)}
                {c.before && c.after && ' → '}
                {c.after && describe(c.after)} ({signed(c.delta)})
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}