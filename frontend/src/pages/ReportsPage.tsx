import { useState } from 'react'
import { Link } from 'react-router-dom'
import { DataTable, MoneyCell, type Column } from '../components/data'
import { PageHeader } from '../components/layout'
import { Button, Field, Panel, Select, Stamp, StatusStamp, type SelectOption } from '../components/ui'
import { PriceLineChart } from '../features/reports/PriceLineChart'
import { StatusBarChart } from '../features/reports/StatusBarChart'
import { useReportData } from '../hooks/useReportData'
import { formatDate } from '../lib/dates'
import { formatAr, sum } from '../lib/money'
import {
  estimatesByStatus,
  invoiceReport,
  priceSeries,
  projectsByStatus,
  varianceReport,
  type ClientBilling,
  type CountTotal,
  type PricePointRow,
  type VarianceRow,
} from '../lib/reports'
import { getStatus } from '../lib/status'
import { UNITS } from '../lib/units'
import type { EstimateStatus } from '../types/estimate'
import type { ProjectStatus } from '../types/project'
import type { TrackingState } from '../lib/tracking'

const pct = (n?: number) => (n === undefined ? '—' : `${String(n).replace('.', ',')} %`)

function StateStamp({ state }: { state: TrackingState }) {
  if (state === 'ok') return <Stamp tone="ok">Dans le budget</Stamp>
  if (state === 'proche') return <Stamp tone="verif">Proche du plafond</Stamp>
  return <Stamp tone="erreur">{state === 'depasse' ? 'Dépassement' : 'Hors budget'}</Stamp>
}

export default function ReportsPage() {
  const { data, error, reload } = useReportData()
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [clientId, setClientId] = useState('all')
  const [projectId, setProjectId] = useState('all')
  const [materialId, setMaterialId] = useState('')

  if (error) {
    return (
      <Panel className="p-6">
        <p className="text-sm font-medium text-brique">Les rapports n’ont pas pu être chargés : {error}</p>
        <Button variant="secondary" className="mt-3" onClick={reload}>
          Réessayer
        </Button>
      </Panel>
    )
  }
  if (!data) return <p className="text-sm text-doux">Chargement des rapports…</p>

  const filters = {
    from: from || undefined,
    to: to || undefined,
    clientId: clientId === 'all' ? undefined : clientId,
    projectId: projectId === 'all' ? undefined : projectId,
  }

  const clientOptions: SelectOption[] = [{ value: 'all', label: 'Tous les clients' }, ...data.clients.map((c) => ({ value: c.id, label: c.name }))]
  const projectOptions: SelectOption[] = [
    { value: 'all', label: 'Tous les projets' },
    ...data.projects.filter((p) => !filters.clientId || p.clientId === filters.clientId).map((p) => ({ value: p.id, label: `${p.reference}, ${p.name}` })),
  ]

  // Un profil sans accès aux factures ou aux dépenses ne voit pas ces sections (jamais affichées à zéro).
  const showBilling = data.access?.invoices !== false
  const showVariance = data.access?.expenses !== false

  const estimates = estimatesByStatus(data, filters).filter((r) => r.count > 0)
  const billing = invoiceReport(data, filters)
  const projects = projectsByStatus(data, filters).filter((r) => r.count > 0)
  const variance = varianceReport(data, filters)

  const materialRows = data.materials.filter((r) => r.prices.length > 0)
  const defaultMaterial = materialRows.find((r) => r.prices.length > 1) ?? materialRows[0]
  const material = materialRows.find((r) => r.material.id === materialId) ?? defaultMaterial
  const series = material ? priceSeries(material) : []

  const estimateColumns: Column<CountTotal<EstimateStatus>>[] = [
    { key: 'status', header: 'Statut', primary: true, cell: (r) => <StatusStamp domain="devis" status={r.status} /> },
    { key: 'count', header: 'Nombre', align: 'right', cell: (r) => <span className="num">{r.count}</span> },
    { key: 'total', header: 'Valeur', align: 'right', cell: (r) => <MoneyCell value={r.total} strong /> },
  ]

  const clientColumns: Column<ClientBilling>[] = [
    { key: 'name', header: 'Client', primary: true, cell: (c) => <Link to={`/clients/${c.clientId}`} className="font-semibold hover:underline">{c.name}</Link> },
    { key: 'billed', header: 'Facturé', align: 'right', cell: (c) => <MoneyCell value={c.billed} /> },
    { key: 'collected', header: 'Encaissé', align: 'right', cell: (c) => <MoneyCell value={c.collected} /> },
    { key: 'outstanding', header: 'Reste', align: 'right', cell: (c) => <MoneyCell value={c.outstanding} strong /> },
  ]

  const projectColumns: Column<{ status: ProjectStatus; count: number }>[] = [
    { key: 'status', header: 'Statut', primary: true, cell: (r) => <StatusStamp domain="projet" status={r.status} /> },
    { key: 'count', header: 'Projets', align: 'right', cell: (r) => <span className="num">{r.count}</span> },
  ]

  const varianceColumns: Column<VarianceRow>[] = [
    {
      key: 'project',
      header: 'Projet',
      primary: true,
      cell: (v) => (
        <>
          <Link to={`/projets/${v.project.id}/suivi`} className="font-semibold hover:underline">
            {v.project.name}
          </Link>
          <span className="num block text-xs font-normal text-doux">Devis {v.estimateNumber}</span>
        </>
      ),
    },
    { key: 'budget', header: 'Budget', align: 'right', cell: (v) => <MoneyCell value={v.row.budget} /> },
    { key: 'engaged', header: 'Engagé', align: 'right', cell: (v) => <MoneyCell value={v.row.engaged} /> },
    { key: 'spent', header: 'Dépensé', align: 'right', cell: (v) => <MoneyCell value={v.row.spent} /> },
    { key: 'remaining', header: 'Reste', align: 'right', cell: (v) => <span className={v.row.remaining < 0 ? 'text-brique' : undefined}><MoneyCell value={v.row.remaining} strong /></span> },
    { key: 'used', header: 'Consommé', align: 'right', cell: (v) => <span className="num">{pct(v.row.usedPct)}</span> },
    { key: 'state', header: 'État', cell: (v) => <StateStamp state={v.row.state} /> },
  ]

  const priceColumns: Column<PricePointRow>[] = [
    { key: 'date', header: 'Date d’effet', primary: true, cell: (p) => formatDate(p.date) },
    { key: 'price', header: 'Prix', align: 'right', cell: (p) => <MoneyCell value={p.price} strong /> },
    { key: 'supplier', header: 'Fournisseur', cell: (p) => p.supplier ?? <span className="text-doux">—</span> },
  ]

  const estimatesTotal = sum(estimates.map((r) => r.total))

  return (
    <>
      <PageHeader title="Rapports" description="Devis, facturation, chantiers, budget et prix. Tout est recalculé à chaque ouverture." />

      <Panel cote className="mb-6 p-5">
        <div className="grid gap-4 md:grid-cols-4">
          <Field label="Du" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          <Field label="Au" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          <Select
            label="Client"
            value={clientId}
            onValueChange={(v) => {
              setClientId(v)
              setProjectId('all')
            }}
            options={clientOptions}
          />
          <Select label="Projet" value={projectId} onValueChange={setProjectId} options={projectOptions} />
        </div>
        <p className="mt-3 text-xs text-doux">
          La période s’applique à la date de création des devis et des projets, à la date d’émission des factures et à la date des dépenses.
        </p>
      </Panel>

      <div className="space-y-6">
        <Panel as="section" cote>
          <h2 className="p-5 pb-3 text-xl">Valeur des devis par statut</h2>
          {estimates.length > 0 && (
            <div className="px-5">
              <StatusBarChart
                data={estimates.map((r) => ({ label: getStatus('devis', r.status).label, value: r.total }))}
                ariaLabel={`Valeur des devis par statut : ${estimates.map((r) => `${getStatus('devis', r.status).label} ${formatAr(r.total)}`).join(', ')}`}
              />
            </div>
          )}
          <DataTable caption="Valeur des devis par statut" rows={estimates} columns={estimateColumns} getRowKey={(r) => r.status} empty="Aucun devis pour ces critères." />
          {estimates.length > 0 && (
            <p className="flex justify-between gap-4 border-t border-encre px-5 py-3 text-sm font-semibold">
              <span>Total</span>
              <span className="num">{formatAr(estimatesTotal)}</span>
            </p>
          )}
        </Panel>

        {showBilling && (
          <Panel as="section" cote>
            <h2 className="p-5 pb-3 text-xl">Facturation</h2>
            <div className="grid gap-px bg-trait sm:grid-cols-4">
              {[
                { label: 'Facturé (émises)', value: formatAr(billing.billed) },
                { label: 'Encaissé', value: formatAr(billing.collected) },
                { label: 'Reste à encaisser', value: formatAr(billing.outstanding) },
                { label: 'Échu', value: `${billing.overdueCount} (${formatAr(billing.overdueAmount)})` },
              ].map((s) => (
                <div key={s.label} className="bg-blanc p-4">
                  <p className="text-xs text-doux">{s.label}</p>
                  <p className="num mt-1 text-lg font-semibold">{s.value}</p>
                </div>
              ))}
            </div>
            <DataTable caption="Facturation par client" rows={billing.byClient} columns={clientColumns} getRowKey={(c) => c.clientId} empty="Aucune facture émise pour ces critères." />
          </Panel>
        )}

        {showVariance && (
          <Panel as="section" cote>
            <h2 className="p-5 pb-3 text-xl">Prévisionnel et réel par projet</h2>
            <p className="px-5 pb-3 text-sm text-doux">Budget = coût direct du devis accepté. Les projets sans devis accepté n’ont pas de budget et n’apparaissent pas.</p>
            <DataTable caption="Budget, engagé et dépensé par projet" rows={variance} columns={varianceColumns} getRowKey={(v) => v.project.id} empty="Aucun projet avec un devis accepté pour ces critères." />
          </Panel>
        )}

        <Panel as="section" cote>
          <h2 className="p-5 pb-3 text-xl">Projets par statut</h2>
          <DataTable caption="Projets par statut" rows={projects} columns={projectColumns} getRowKey={(r) => r.status} empty="Aucun projet pour ces critères." />
        </Panel>

        <Panel as="section" cote>
          <div className="flex flex-wrap items-end justify-between gap-4 p-5 pb-3">
            <h2 className="text-xl">Évolution du prix d’un matériau</h2>
            {materialRows.length > 0 && (
              <div className="w-full sm:w-72">
                <Select
                  label="Matériau"
                  value={material?.material.id ?? ''}
                  onValueChange={setMaterialId}
                  options={materialRows.map((r) => ({ value: r.material.id, label: r.material.name }))}
                />
              </div>
            )}
          </div>
          {!material ? (
            <p className="p-5 pt-0 text-sm text-doux">Aucun prix enregistré.</p>
          ) : (
            <>
              <p className="px-5 text-sm text-doux">
                Prix par {UNITS[material.material.purchaseUnit].label.toLowerCase()}. Un prix reste en vigueur jusqu’au suivant.
              </p>
              <div className="px-5 pt-3">
                <PriceLineChart data={series} ariaLabel={`Évolution du prix de ${material.material.name} : ${series.map((p) => `${formatDate(p.date)} ${formatAr(p.price)}`).join(', ')}`} />
              </div>
              <DataTable caption={`Historique des prix de ${material.material.name}`} rows={series} columns={priceColumns} getRowKey={(p) => p.date + p.price} />
            </>
          )}
        </Panel>
      </div>
    </>
  )
}