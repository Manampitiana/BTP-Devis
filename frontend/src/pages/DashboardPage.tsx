import { Link } from 'react-router-dom'
import { CircleCheck } from 'lucide-react'
import { DataTable, MoneyCell, type Column } from '../components/data'
import { PageHeader } from '../components/layout'
import { Alert, Button, Panel, StatusStamp } from '../components/ui'
import { StatusBarChart } from '../features/reports/StatusBarChart'
import { useReportData } from '../hooks/useReportData'
import { formatDate } from '../lib/dates'
import { latestVersion, versionTotals } from '../lib/estimates'
import { confirmedPaid, invoiceStatus } from '../lib/invoices'
import { formatAr } from '../lib/money'
import { dashboardAlerts, dashboardKpis, estimatesByStatus } from '../lib/reports'
import { getStatus } from '../lib/status'
import type { Estimate } from '../types/estimate'

export default function DashboardPage() {
  const { data, error, reload } = useReportData()

  if (error) {
    return (
      <Panel className="p-6">
        <p className="text-sm font-medium text-brique">Le tableau de bord n’a pas pu être chargé : {error}</p>
        <Button variant="secondary" className="mt-3" onClick={reload}>
          Réessayer
        </Button>
      </Panel>
    )
  }
  if (!data) return <p className="text-sm text-doux">Chargement du tableau de bord…</p>

  const kpis = dashboardKpis(data)
  const alerts = dashboardAlerts(data)
  const byStatus = estimatesByStatus(data).filter((r) => r.count > 0)
  const chart = byStatus.map((r) => ({ label: getStatus('devis', r.status).label, value: r.total }))

  const projectMap = new Map(data.projects.map((p) => [p.id, p]))
  const clientName = new Map(data.clients.map((c) => [c.id, c.name]))
  const clientOfProject = (projectId: string) => {
    const p = projectMap.get(projectId)
    return p ? (clientName.get(p.clientId) ?? '') : ''
  }

  const overdue = data.invoices
    .filter((r) => invoiceStatus(r.invoice, r.payments) === 'echue')
    .map((r) => ({ ...r, remaining: r.invoice.amount - confirmedPaid(r.payments) }))
  const recent = [...data.estimates].sort((a, b) => b.number.localeCompare(a.number)).slice(0, 5)
  const active = data.projects.filter((p) => p.status === 'en_cours')

  const stats = [
    { label: 'Devis en cours', value: String(kpis.openEstimates.count), hint: formatAr(kpis.openEstimates.total) },
    { label: 'Devis acceptés', value: String(kpis.acceptedEstimates.count), hint: formatAr(kpis.acceptedEstimates.total) },
    { label: 'Projets en cours', value: String(kpis.activeProjects), hint: 'Chantiers ouverts' },
    { label: 'Encaissé', value: formatAr(kpis.collected), hint: 'Paiements confirmés' },
    { label: 'Reste à encaisser', value: formatAr(kpis.outstanding), hint: 'Factures émises' },
    { label: 'Factures échues', value: String(kpis.overdueCount), hint: formatAr(kpis.overdueAmount) },
  ]

  const estimateColumns: Column<Estimate>[] = [
    {
      key: 'number',
      header: 'Devis',
      primary: true,
      cell: (e) => (
        <>
          <Link to={`/devis/${e.id}`} className="font-semibold hover:underline">
            <span className="num">{e.number}</span>
          </Link>
          <span className="block text-xs font-normal text-doux">{e.title}</span>
        </>
      ),
    },
    { key: 'status', header: 'Statut', cell: (e) => <StatusStamp domain="devis" status={latestVersion(e).status} /> },
    { key: 'total', header: 'Total', align: 'right', cell: (e) => <MoneyCell value={versionTotals(latestVersion(e)).total} strong /> },
  ]

  return (
    <>
      <PageHeader
        title="Tableau de bord"
        description="Ce qui demande votre attention, et l’état de vos devis, chantiers et factures."
        actions={
          <Link to="/rapports" className="btn-secondary">
            Voir les rapports
          </Link>
        }
      />

      <section aria-label="À traiter" className="mb-6">
        <h2 className="mb-3 text-xl">À traiter</h2>
        {alerts.length === 0 ? (
          <p className="flex items-center gap-2 border border-riziere bg-riziere-pale px-3 py-2 text-sm font-medium text-riziere">
            <CircleCheck size={16} aria-hidden /> Rien à traiter pour le moment.
          </p>
        ) : (
          alerts.map((a) => (
            <Alert
              key={a.id}
              tone={a.tone}
              action={
                <Link to={a.to} className="btn-secondary">
                  Voir
                </Link>
              }
            >
              {a.message}
            </Alert>
          ))
        )}
      </section>

      <Panel cote className="mb-6 grid gap-px bg-trait sm:grid-cols-2 lg:grid-cols-3">
        {stats.map((s) => (
          <div key={s.label} className="bg-blanc p-4">
            <p className="text-xs text-doux">{s.label}</p>
            <p className="num mt-1 text-xl font-semibold">{s.value}</p>
            <p className="num mt-0.5 text-xs text-doux">{s.hint}</p>
          </div>
        ))}
      </Panel>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel as="section" className="p-5">
          <h2 className="mb-3 text-xl">Valeur des devis par statut</h2>
          {chart.length === 0 ? (
            <p className="text-sm text-doux">Aucun devis pour le moment.</p>
          ) : (
            <>
              <StatusBarChart data={chart} ariaLabel={`Valeur des devis par statut : ${chart.map((c) => `${c.label} ${formatAr(c.value)}`).join(', ')}`} />
              <p className="mt-2 text-xs text-doux">Détail et filtres dans les rapports.</p>
            </>
          )}
        </Panel>

        <Panel as="section">
          <h2 className="p-5 pb-3 text-xl">Devis récents</h2>
          <DataTable caption="Devis récents" rows={recent} columns={estimateColumns} getRowKey={(e) => e.id} empty="Aucun devis." />
        </Panel>

        <Panel as="section" className="p-5">
          <h2 className="mb-3 text-xl">Factures à encaisser en retard</h2>
          {overdue.length === 0 ? (
            <p className="text-sm text-doux">Aucune facture échue.</p>
          ) : (
            <ul className="divide-y divide-trait">
              {overdue.map(({ invoice, remaining }) => (
                <li key={invoice.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div>
                    <Link to={`/factures/${invoice.id}`} className="font-semibold hover:underline">
                      <span className="num">{invoice.number}</span>
                    </Link>
                    <span className="block text-xs text-doux">
                      {clientOfProject(invoice.projectId)}
                      {invoice.dueDate ? `, échue le ${formatDate(invoice.dueDate)}` : ''}
                    </span>
                  </div>
                  <MoneyCell value={remaining} strong />
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel as="section" className="p-5">
          <h2 className="mb-3 text-xl">Projets en cours</h2>
          {active.length === 0 ? (
            <p className="text-sm text-doux">Aucun projet en cours.</p>
          ) : (
            <ul className="divide-y divide-trait">
              {active.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div>
                    <Link to={`/projets/${p.id}`} className="font-semibold hover:underline">
                      {p.name}
                    </Link>
                    <span className="block text-xs text-doux">{clientName.get(p.clientId) ?? ''}</span>
                  </div>
                  <Link to={`/projets/${p.id}/suivi`} className="btn-quiet">
                    Suivi réel
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  )
}