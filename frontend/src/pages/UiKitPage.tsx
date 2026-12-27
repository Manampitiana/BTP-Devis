/**
 * Aperçu du UI kit (Lôt C) relié à la logique du Lôt B. Sera remplacé par le routeur au Lôt D.
 */
import { useState } from 'react'
import { Save } from 'lucide-react'
import { Button, Field, Modal, Panel, Select, StatusStamp, type SelectOption } from '../components/ui'
import { DataTable, MoneyCell, QtyCell, type Column } from '../components/data'
import type { MeasureStatus } from '../lib/formulas'
import { computeTotals, formatAr, lineAmount, type CostCategory } from '../lib/money'
import { parseQty, type Unit } from '../lib/units'

interface Row {
  id: string
  code: string
  label: string
  quantity: number
  unit: Unit
  unitPrice: number
  category: CostCategory
  status: MeasureStatus
}

const ROWS: Row[] = [
  { id: '1', code: 'GO-01', label: 'Dalle béton armé', quantity: 12.5, unit: 'm3', unitPrice: 420000, category: 'materiaux', status: 'calculee' },
  { id: '2', code: 'GO-02', label: 'Poteaux béton armé', quantity: 3.2, unit: 'm3', unitPrice: 510000, category: 'materiaux', status: 'a_verifier' },
  { id: '3', code: 'RV-01', label: 'Carrelage 60 × 60', quantity: 48, unit: 'm2', unitPrice: 45000, category: 'materiaux', status: 'calculee' },
  { id: '4', code: 'MO-01', label: 'Pose carrelage', quantity: 48, unit: 'm2', unitPrice: 12000, category: 'main_oeuvre', status: 'calculee' },
]

const COLUMNS: Column<Row>[] = [
  { key: 'label', header: 'Désignation', primary: true, cell: (r) => (<><span className="num mr-2 text-xs text-doux">{r.code}</span>{r.label}</>) },
  { key: 'qty', header: 'Quantité', align: 'right', cell: (r) => <QtyCell value={r.quantity} unit={r.unit} status={r.status} /> },
  { key: 'pu', header: 'Prix unitaire', align: 'right', cell: (r) => <MoneyCell value={r.unitPrice} /> },
  { key: 'amount', header: 'Montant', align: 'right', cell: (r) => <MoneyCell value={lineAmount(r.quantity, r.unitPrice)} strong /> },
]

const LOTS: SelectOption[] = [
  { value: 'terrassement', label: 'Terrassement' },
  { value: 'fondations', label: 'Fondations' },
  { value: 'gros-oeuvre', label: 'Gros œuvre' },
  { value: 'revetements', label: 'Revêtements' },
]

export default function UiKitPage() {
  const [taxInput, setTaxInput] = useState('0')
  const [lot, setLot] = useState('gros-oeuvre')
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [saving, setSaving] = useState(false)

  const parsed = parseQty(taxInput)
  const taxError = !parsed.ok ? parsed.error : parsed.value > 100 ? 'Le taux doit être entre 0 et 100' : undefined
  const taxPct = parsed.ok && parsed.value <= 100 ? parsed.value : 0

  const totals = computeTotals(ROWS, { overheadPct: 0, discountPct: 0, taxPct })

  function save() {
    setSaving(true)
    window.setTimeout(() => setSaving(false), 900)
  }

  return (
    <div>
      <header className="mb-8 border-b border-encre pb-5">
        <h1>Composants</h1>
        <p className="mt-2 text-doux">Lôt C : composants reliés au moteur de calcul du lôt B.</p>
      </header>

      <Panel cote className="mb-8">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-trait p-4">
          <div className="flex items-center gap-3">
            <h2 className="text-xl">Devis D-2026-014</h2>
            <StatusStamp domain="devis" status="en_validation" />
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" loading={saving} onClick={save}>
              <Save size={16} aria-hidden /> Enregistrer
            </Button>
            <Button onClick={() => setConfirmOpen(true)}>Valider le devis</Button>
          </div>
        </div>
        <DataTable caption="Lignes du devis" rows={ROWS} columns={COLUMNS} getRowKey={(r) => r.id} />
      </Panel>

      <div className="grid gap-6 md:grid-cols-2">
        <Panel className="space-y-4 p-5">
          <Select label="Lot" value={lot} onValueChange={setLot} options={LOTS} />
          <Field
            label="Taxe applicable"
            suffix="%"
            numeric
            value={taxInput}
            onChange={(e) => setTaxInput(e.target.value)}
            error={taxError}
            hint="Défini par l’organisation, aucun taux imposé."
          />
        </Panel>
        <Panel className="p-5">
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between"><dt className="text-doux">Coût direct</dt><dd><MoneyCell value={totals.directCost} /></dd></div>
            <div className="flex justify-between"><dt className="text-doux">Taxe</dt><dd><MoneyCell value={totals.tax} /></dd></div>
            <div className="flex items-baseline justify-between border-t border-encre pt-3">
              <dt className="font-semibold">Total à payer</dt>
              <dd className="num text-xl font-semibold">{formatAr(totals.total)}</dd>
            </div>
          </dl>
        </Panel>
      </div>

      <Modal
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Valider ce devis ?"
        description="Les prix et quantités seront figés. Une modification créera une nouvelle version."
        footer={
          <>
            <Button variant="quiet" onClick={() => setConfirmOpen(false)}>Annuler</Button>
            <Button onClick={() => setConfirmOpen(false)}>Valider le devis</Button>
          </>
        }
      >
        <p className="text-sm">Une quantité reste à vérifier : poteaux béton armé (GO-02).</p>
      </Modal>
    </div>
  )
}