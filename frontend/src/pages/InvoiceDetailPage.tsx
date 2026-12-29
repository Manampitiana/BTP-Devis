import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { FileText, Pencil, Plus } from 'lucide-react'
import { DataTable, MoneyCell, type Column } from '../components/data'
import { PageHeader } from '../components/layout'
import { Alert, Button, DetailRow as Row, Modal, Notice, Panel, Stamp, StatusStamp } from '../components/ui'
import { FilesButton } from '../features/files/FilesButton'
import { InvoiceEditModal } from '../features/invoices/InvoiceEditModal'
import { PaymentModal } from '../features/invoices/PaymentModal'
import { KIND_LABEL, PAYMENT_METHOD_LABEL } from '../features/invoices/schema'
import { useAsyncData } from '../hooks/useAsyncData'
import { useNotice } from '../hooks/useNotice'
import { formatDate } from '../lib/dates'
import { committedPaid, confirmedPaid, invoiceStatus } from '../lib/invoices'
import { formatAr } from '../lib/money'
import { daysBetween, todayIso } from '../lib/pricing'
import { clientsService } from '../services/clients'
import { invoicesService } from '../services/invoices'
import { projectsService } from '../services/projects'
import type { Payment, PaymentStatus } from '../types/invoice'
import { useAuth } from '../contexts/AuthContext'

type Confirm = { type: 'emit' } | { type: 'cancel' } | { type: 'refund'; payment: Payment } | null

export default function InvoiceDetailPage() {
  const { invoiceId = '' } = useParams()
  const { can, user } = useAuth()
  const row = useAsyncData(() => invoicesService.get(invoiceId), [invoiceId])
  const project = useAsyncData(
    () => (row.data ? projectsService.get(row.data.invoice.projectId) : Promise.resolve(null)),
    [row.data?.invoice.projectId],
  )
  const client = useAsyncData(
    () => (project.data ? clientsService.get(project.data.clientId) : Promise.resolve(null)),
    [project.data?.clientId],
  )

  const [editOpen, setEditOpen] = useState(false)
  const [paymentOpen, setPaymentOpen] = useState(false)
  const [confirm, setConfirm] = useState<Confirm>(null)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string>()
  const { message, show } = useNotice()

  if (row.error) {
    return (
      <Panel className="p-6">
        <p className="text-sm font-medium text-brique">La facture n’a pas pu être chargée : {row.error}</p>
        <Button variant="secondary" className="mt-3" onClick={row.reload}>
          Réessayer
        </Button>
      </Panel>
    )
  }
  if (row.data === undefined && row.loading) return <p className="text-sm text-doux">Chargement de la facture…</p>

  const data = row.data
  if (!data) {
    return (
      <Panel className="p-6">
        <h1 className="text-xl md:text-3xl">Facture introuvable</h1>
        <p className="mt-2 text-sm text-doux">Cette facture n’existe pas ou a été retirée.</p>
        <Link to="/factures" className="btn-primary mt-4">
          Retour aux factures
        </Link>
      </Panel>
    )
  }

  const { invoice, payments } = data
  const status = invoiceStatus(invoice, payments)
  const paid = confirmedPaid(payments)
  const remaining = Math.max(invoice.amount - paid, 0)
  const room = Math.max(invoice.amount - committedPaid(payments), 0)
  const live = invoice.baseStatus === 'emise'
  const sorted = [...payments].sort((a, b) => b.date.localeCompare(a.date))

  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true)
    setActionError(undefined)
    try {
      await action()
      show(success)
      row.reload()
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'L’action a échoué.')
    } finally {
      setBusy(false)
      setConfirm(null)
    }
  }

  const setPayment = (p: Payment, to: PaymentStatus, success: string) => run(() => invoicesService.setPaymentStatus(p.id, to), success)

  const columns: Column<Payment>[] = [
    { key: 'date', header: 'Date', primary: true, cell: (p) => formatDate(p.date) },
    { key: 'method', header: 'Mode', cell: (p) => PAYMENT_METHOD_LABEL[p.method] },
    { key: 'ref', header: 'Référence', cell: (p) => (p.reference ? <span className="num">{p.reference}</span> : <span className="text-doux">—</span>) },
    { key: 'amount', header: 'Montant', align: 'right', cell: (p) => <MoneyCell value={p.amount} strong /> },
    { key: 'status', header: 'Statut', cell: (p) => <StatusStamp domain="paiement" status={p.status} /> },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      cell: (p) => (
        <span className="flex flex-wrap justify-end gap-1">
          {user?.role !== 'client' && (
            <FilesButton
              base={`/payments/${p.id}/files`}
              label="Preuve"
              title="Preuve de paiement"
              canAdd={can('creer', 'payments')}
              canRemove={can('valider', 'payments')}
            />
          )}
          {p.status === 'en_attente' && can('valider', 'payments') && (
            <>
              <Button variant="quiet" loading={busy} onClick={() => setPayment(p, 'confirme', 'Paiement confirmé.')}>
                Confirmer
              </Button>
              <Button variant="quiet" className="text-brique" loading={busy} onClick={() => setPayment(p, 'rejete', 'Paiement rejeté.')}>
                Rejeter
              </Button>
            </>
          )}
          {p.status === 'confirme' && (
            <>
              <Link to={`/factures/${invoice.id}/recu/${p.id}`} className="btn-quiet">
                Reçu
              </Link>
              {can('valider', 'payments') && (
                <Button variant="quiet" className="text-brique" onClick={() => setConfirm({ type: 'refund', payment: p })}>
                  Rembourser
                </Button>
              )}
            </>
          )}
        </span>
      ),
    },
  ]

  const confirmText: Record<'emit' | 'cancel' | 'refund', { title: string; text: string; action: string }> = {
    emit: {
      title: 'Émettre cette facture ?',
      text: 'La facture sera figée et pourra recevoir des paiements. Pour la corriger ensuite, il faudra l’annuler et en créer une autre.',
      action: 'Émettre la facture',
    },
    cancel: {
      title: 'Annuler cette facture ?',
      text: 'Le montant redeviendra disponible à la facturation du devis. Cette action est définitive.',
      action: 'Annuler la facture',
    },
    refund: {
      title: 'Marquer ce paiement comme remboursé ?',
      text: 'Le montant ne comptera plus dans ce qui a été encaissé.',
      action: 'Marquer remboursé',
    },
  }

  function runConfirm() {
    if (!confirm) return
    if (confirm.type === 'emit') return run(() => invoicesService.emit(invoice.id), 'Facture émise.')
    if (confirm.type === 'cancel') return run(() => invoicesService.cancel(invoice.id), 'Facture annulée.')
    return setPayment(confirm.payment, 'rembourse', 'Paiement marqué remboursé.')
  }

  return (
    <>
      <PageHeader
        title={invoice.number}
        description={invoice.label}
        actions={
          <>
            {invoice.baseStatus === 'brouillon' && (
              <>
                {can('valider', 'invoices') && <Button onClick={() => setConfirm({ type: 'emit' })}>Émettre</Button>}
                {can('modifier', 'invoices') && (
                  <Button variant="secondary" onClick={() => setEditOpen(true)}>
                    <Pencil size={16} aria-hidden /> Modifier
                  </Button>
                )}
              </>
            )}
            {live && room > 0 && can('creer', 'payments') && (
              <Button onClick={() => setPaymentOpen(true)}>
                <Plus size={16} aria-hidden /> Enregistrer un paiement
              </Button>
            )}
            {can('exporter', 'invoices') && (
              <Link to={`/factures/${invoice.id}/apercu`} className="btn-secondary">
                <FileText size={16} aria-hidden /> Aperçu PDF
              </Link>
            )}
            {invoice.baseStatus !== 'annulee' && can('valider', 'invoices') && (
              <Button variant="quiet" className="text-brique" onClick={() => setConfirm({ type: 'cancel' })}>
                Annuler
              </Button>
            )}
          </>
        }
      />

      {message && <Notice>{message}</Notice>}
      {actionError && <Alert tone="erreur">{actionError}</Alert>}
      {status === 'echue' && invoice.dueDate && (
        <Alert tone="erreur">
          Échéance dépassée depuis {daysBetween(invoice.dueDate, todayIso())} jour(s). Reste à encaisser : {formatAr(remaining)}.
        </Alert>
      )}
      {invoice.baseStatus === 'brouillon' && <Alert>Brouillon : la facture n’est pas encore émise et ne peut pas recevoir de paiement.</Alert>}

      <div className="mb-4 flex flex-wrap gap-2">
        <StatusStamp domain="facture" status={status} />
        <Stamp>{KIND_LABEL[invoice.kind]}</Stamp>
        {invoice.isDemo && <Stamp>Démonstration</Stamp>}
      </div>

      <Panel cote className="mb-6 grid gap-px bg-trait sm:grid-cols-3">
        <div className="bg-blanc p-4">
          <p className="text-xs text-doux">Montant de la facture</p>
          <p className="num mt-1 text-xl font-semibold">{formatAr(invoice.amount)}</p>
        </div>
        <div className="bg-blanc p-4">
          <p className="text-xs text-doux">Réglé</p>
          <p className="num mt-1 text-xl font-semibold">{formatAr(paid)}</p>
        </div>
        <div className="bg-blanc p-4">
          <p className="text-xs text-doux">Reste à payer</p>
          <p className={`num mt-1 text-xl font-semibold ${remaining > 0 && live ? 'text-chantier' : ''}`}>{formatAr(remaining)}</p>
        </div>
      </Panel>

      <div className="grid gap-6 md:grid-cols-2">
        <Panel className="p-5">
          <h2 className="mb-2 text-xl">Facture</h2>
          <dl className="divide-y divide-trait">
            <Row label="Devis">
              <Link to={`/devis/${invoice.estimateId}`} className="font-medium hover:underline">
                <span className="num">{invoice.estimateNumber}</span>, {invoice.estimateTitle}
              </Link>
            </Row>
            <Row label="Total du devis">
              <span className="num">{formatAr(invoice.estimateTotal)}</span>
            </Row>
            <Row label="Émission">{invoice.issueDate ? formatDate(invoice.issueDate) : undefined}</Row>
            <Row label="Échéance">{invoice.dueDate ? formatDate(invoice.dueDate) : undefined}</Row>
            <Row label="Notes">{invoice.notes}</Row>
          </dl>
        </Panel>

        <Panel className="p-5">
          <h2 className="mb-2 text-xl">Client et projet</h2>
          <dl className="divide-y divide-trait">
            <Row label="Client">
              {client.data && (
                <Link to={`/clients/${client.data.id}`} className="font-medium hover:underline">
                  {client.data.name}
                </Link>
              )}
            </Row>
            <Row label="Projet">
              {project.data && (
                <Link to={`/projets/${project.data.id}`} className="font-medium hover:underline">
                  {project.data.name}
                </Link>
              )}
            </Row>
          </dl>
        </Panel>

        <Panel as="section" cote className="md:col-span-2">
          <h2 className="p-5 pb-3 text-xl">Paiements</h2>
          <DataTable
            caption={`Paiements de la facture ${invoice.number}`}
            rows={sorted}
            columns={columns}
            getRowKey={(p) => p.id}
            empty={live ? 'Aucun paiement enregistré. Utilisez « Enregistrer un paiement ».' : 'Aucun paiement : la facture n’est pas émise.'}
          />
        </Panel>
      </div>

      <InvoiceEditModal
        open={editOpen}
        onOpenChange={setEditOpen}
        invoice={invoice}
        onSaved={() => {
          show('Facture enregistrée.')
          row.reload()
        }}
      />

      <PaymentModal
        open={paymentOpen}
        onOpenChange={setPaymentOpen}
        invoice={invoice}
        remaining={room}
        onSaved={() => {
          show('Paiement enregistré.')
          row.reload()
        }}
      />

      <Modal
        open={confirm !== null}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm ? confirmText[confirm.type].title : ''}
        description={confirm ? confirmText[confirm.type].text : undefined}
        footer={
          <>
            <Button variant="quiet" onClick={() => setConfirm(null)}>
              Retour
            </Button>
            <Button variant={confirm && confirm.type !== 'emit' ? 'danger' : 'primary'} loading={busy} onClick={runConfirm}>
              {confirm ? confirmText[confirm.type].action : ''}
            </Button>
          </>
        }
      />
    </>
  )
}