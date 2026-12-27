import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { DataTable, MoneyCell, type Column } from '../components/data'
import { PageHeader } from '../components/layout'
import { Alert, Button, Field, Panel, Select, Stamp, StatusStamp, type SelectOption } from '../components/ui'
import { CreateInvoiceModal } from '../features/invoices/CreateInvoiceModal'
import { KIND_LABEL } from '../features/invoices/schema'
import { useAsyncData } from '../hooks/useAsyncData'
import { formatDate } from '../lib/dates'
import { accountSummary, confirmedPaid, invoiceStatus, type InvoiceDisplayStatus } from '../lib/invoices'
import { formatAr } from '../lib/money'
import { STATUSES } from '../lib/status'
import { clientsService } from '../services/clients'
import { invoicesService } from '../services/invoices'
import { projectsService } from '../services/projects'
import type { Invoice, Payment } from '../types/invoice'

interface Row {
  invoice: Invoice
  payments: Payment[]
  status: InvoiceDisplayStatus
  paid: number
}

const STATUS_FILTER: readonly SelectOption[] = [
  { value: 'all', label: 'Tous les statuts' },
  ...Object.entries(STATUSES.facture).map(([value, info]) => ({ value, label: info.label })),
]

const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export default function InvoicesPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const preselect = params.get('devis') ?? undefined
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('all')
  const [createOpen, setCreateOpen] = useState(Boolean(preselect))

  const invoices = useAsyncData(() => invoicesService.list(), [])
  const projects = useAsyncData(() => projectsService.list({ includeArchived: true }), [])
  const clients = useAsyncData(() => clientsService.list({ includeArchived: true }), [])

  const projectMap = new Map((projects.data ?? []).map((p) => [p.id, p]))
  const clientMap = new Map((clients.data ?? []).map((c) => [c.id, c.name]))

  const all: Row[] = (invoices.data ?? []).map((r) => ({ ...r, status: invoiceStatus(r.invoice, r.payments), paid: confirmedPaid(r.payments) }))
  const summary = accountSummary(invoices.data ?? [])
  const overdue = all.filter((r) => r.status === 'echue').length

  const needle = normalize(search.trim())
  const rows = all
    .filter((r) => status === 'all' || r.status === status)
    .filter((r) => {
      if (!needle) return true
      const p = projectMap.get(r.invoice.projectId)
      return [r.invoice.number, r.invoice.label, r.invoice.estimateNumber, p?.name, p ? clientMap.get(p.clientId) : undefined].some(
        (v) => v && normalize(v).includes(needle),
      )
    })

  const columns: Column<Row>[] = [
    {
      key: 'number',
      header: 'Facture',
      primary: true,
      cell: ({ invoice: i }) => (
        <>
          <Link to={`/factures/${i.id}`} className="font-semibold hover:underline">
            <span className="num">{i.number}</span>
          </Link>
          <span className="block text-xs font-normal text-doux">{i.label}</span>
        </>
      ),
    },
    {
      key: 'client',
      header: 'Client',
      cell: ({ invoice: i }) => {
        const p = projectMap.get(i.projectId)
        return p ? (
          <>
            {clientMap.get(p.clientId) ?? '…'}
            <span className="block text-xs text-doux">{p.name}</span>
          </>
        ) : (
          '…'
        )
      },
    },
    { key: 'kind', header: 'Type', cell: ({ invoice: i }) => <Stamp>{KIND_LABEL[i.kind]}</Stamp> },
    {
      key: 'status',
      header: 'Statut',
      cell: (r) => (
        <span className="flex flex-wrap gap-1">
          <StatusStamp domain="facture" status={r.status} />
          {r.invoice.isDemo && <Stamp>Démonstration</Stamp>}
        </span>
      ),
    },
    { key: 'due', header: 'Échéance', cell: ({ invoice: i }) => (i.dueDate ? formatDate(i.dueDate) : <span className="text-doux">—</span>) },
    { key: 'amount', header: 'Montant', align: 'right', cell: ({ invoice: i }) => <MoneyCell value={i.amount} strong /> },
    {
      key: 'balance',
      header: 'Reste à payer',
      align: 'right',
      cell: (r) => (r.invoice.baseStatus === 'emise' ? <MoneyCell value={Math.max(r.invoice.amount - r.paid, 0)} /> : <span className="text-doux">—</span>),
    },
  ]

  return (
    <>
      <PageHeader
        title="Factures"
        actionsRequire={{ action: 'creer', resource: 'invoices' }}
        description="Acomptes, factures intermédiaires et soldes, avec leurs paiements."
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus size={16} aria-hidden /> Nouvelle facture
          </Button>
        }
      />

      {overdue > 0 && (
        <Alert
          tone="erreur"
          action={
            <Button variant="secondary" onClick={() => setStatus('echue')}>
              Voir
            </Button>
          }
        >
          {overdue} {overdue > 1 ? 'factures sont échues' : 'facture est échue'} avec un reste à encaisser.
        </Alert>
      )}

      <Panel cote className="mb-6 grid gap-px bg-trait sm:grid-cols-3">
        {[
          { label: 'Facturé (factures émises)', value: summary.billed },
          { label: 'Encaissé', value: summary.paid },
          { label: 'Reste à encaisser', value: summary.balance },
        ].map((s) => (
          <div key={s.label} className="bg-blanc p-4">
            <p className="text-xs text-doux">{s.label}</p>
            <p className="num mt-1 text-xl font-semibold">{formatAr(s.value)}</p>
          </div>
        ))}
      </Panel>

      <div className="mb-4 grid gap-4 md:grid-cols-[1fr_14rem]">
        <Field label="Rechercher" type="search" placeholder="Numéro, libellé, devis, client ou projet" value={search} onChange={(e) => setSearch(e.target.value)} />
        <Select label="Statut" value={status} onValueChange={setStatus} options={STATUS_FILTER} />
      </div>

      <Panel cote className="min-h-32">
        {invoices.error ? (
          <div className="p-6">
            <p className="text-sm font-medium text-brique">La liste n’a pas pu être chargée : {invoices.error}</p>
            <Button variant="secondary" className="mt-3" onClick={invoices.reload}>
              Réessayer
            </Button>
          </div>
        ) : !invoices.data ? (
          <p className="p-6 text-sm text-doux">Chargement des factures…</p>
        ) : (
          <DataTable
            caption="Liste des factures"
            rows={rows}
            columns={columns}
            getRowKey={(r) => r.invoice.id}
            empty={search || status !== 'all' ? 'Aucune facture ne correspond à ces critères.' : 'Aucune facture pour le moment. Facturez un devis accepté avec « Nouvelle facture ».'}
          />
        )}
      </Panel>

      <CreateInvoiceModal
        open={createOpen}
        onOpenChange={setCreateOpen}
        defaultEstimateId={preselect}
        onCreated={(i) => navigate(`/factures/${i.id}`)}
      />
    </>
  )
}