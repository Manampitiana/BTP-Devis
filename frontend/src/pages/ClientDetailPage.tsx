import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArchiveRestore, Archive, Pencil } from 'lucide-react'
import { MoneyCell } from '../components/data'
import { PageHeader } from '../components/layout'
import { Button, DetailRow as Row, Modal, Notice, Panel, Stamp, StatusStamp } from '../components/ui'
import { ClientFormModal } from '../features/clients/ClientFormModal'
import { CLIENT_TYPE_LABEL } from '../features/clients/schema'
import { useAsyncData } from '../hooks/useAsyncData'
import { useNotice } from '../hooks/useNotice'
import { formatDate } from '../lib/dates'
import { accountSummary, confirmedPaid, invoiceStatus } from '../lib/invoices'
import { formatAr } from '../lib/money'
import { clientsService } from '../services/clients'
import { invoicesService } from '../services/invoices'
import { projectsService } from '../services/projects'

export default function ClientDetailPage() {
  const { clientId = '' } = useParams()
  const { data: client, loading, error, reload } = useAsyncData(() => clientsService.get(clientId), [clientId])
  const { data: projects } = useAsyncData(() => projectsService.list({ clientId, includeArchived: true }), [clientId])
  const { data: invoiceRows } = useAsyncData(() => invoicesService.list(), [clientId])
  const projectIds = new Set((projects ?? []).map((p) => p.id))
  const clientInvoices = (invoiceRows ?? []).filter((r) => projectIds.has(r.invoice.projectId))
  const account = accountSummary(clientInvoices)
  const [editOpen, setEditOpen] = useState(false)
  const [archiveOpen, setArchiveOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const { message, show } = useNotice()

  if (error) {
    return (
      <Panel className="p-6">
        <p className="text-sm font-medium text-brique">La fiche n’a pas pu être chargée : {error}</p>
        <Button variant="secondary" className="mt-3" onClick={reload}>
          Réessayer
        </Button>
      </Panel>
    )
  }

  if (client === undefined && loading) return <p className="text-sm text-doux">Chargement de la fiche…</p>

  if (!client) {
    return (
      <Panel className="p-6">
        <h1 className="text-xl md:text-3xl">Client introuvable</h1>
        <p className="mt-2 text-sm text-doux">Cette fiche n’existe pas ou a été retirée.</p>
        <Link to="/clients" className="btn-primary mt-4">
          Retour aux clients
        </Link>
      </Panel>
    )
  }

  async function toggleArchive() {
    if (!client) return
    setBusy(true)
    try {
      const next = !client.archived
      await clientsService.setArchived(client.id, next)
      setArchiveOpen(false)
      show(next ? 'Client archivé.' : 'Client restauré.')
      reload()
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader
        title={client.name}
        actionsRequire={{ action: 'modifier', resource: 'clients' }}
        description={`${CLIENT_TYPE_LABEL[client.type]}, client depuis le ${formatDate(client.createdAt)}`}
        actions={
          <>
            <Button variant="secondary" onClick={() => setEditOpen(true)}>
              <Pencil size={16} aria-hidden /> Modifier
            </Button>
            <Button variant="quiet" onClick={() => setArchiveOpen(true)}>
              {client.archived ? <ArchiveRestore size={16} aria-hidden /> : <Archive size={16} aria-hidden />}
              {client.archived ? 'Restaurer' : 'Archiver'}
            </Button>
          </>
        }
      />

      {message && <Notice>{message}</Notice>}

      <div className="mb-4 flex flex-wrap gap-2">
        {client.archived && <Stamp tone="erreur">Archivé</Stamp>}
        {client.isDemo && <Stamp>Démonstration</Stamp>}
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Panel cote className="p-5">
          <h2 className="mb-2 text-xl">Coordonnées</h2>
          <dl className="divide-y divide-trait">
            {client.type === 'entreprise' && <Row label="Contact">{client.contactName}</Row>}
            <Row label="Téléphone">{client.phone && <span className="num">{client.phone}</span>}</Row>
            <Row label="E-mail">{client.email}</Row>
          </dl>
        </Panel>

        <Panel cote className="p-5">
          <h2 className="mb-2 text-xl">Adresses</h2>
          <dl className="divide-y divide-trait">
            <Row label="Facturation">{client.billingAddress}</Row>
            <Row label="Chantier">{client.siteAddress ?? (client.billingAddress ? 'Identique à la facturation' : undefined)}</Row>
          </dl>
        </Panel>

        {client.type === 'entreprise' && (client.nif || client.stat) && (
          <Panel className="p-5">
            <h2 className="mb-2 text-xl">Informations légales</h2>
            <dl className="divide-y divide-trait">
              <Row label="NIF">{client.nif && <span className="num">{client.nif}</span>}</Row>
              <Row label="STAT">{client.stat && <span className="num">{client.stat}</span>}</Row>
            </dl>
          </Panel>
        )}

        <Panel className="p-5 md:col-span-2">
          <h2 className="mb-2 text-xl">Projets</h2>
          {!projects || projects.length === 0 ? (
            <p className="text-sm text-doux">
              Aucun projet pour ce client. Les devis, factures et règlements apparaîtront ici dans les prochains lôts.
            </p>
          ) : (
            <ul className="divide-y divide-trait">
              {projects.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div>
                    <Link to={`/projets/${p.id}`} className="font-semibold hover:underline">
                      {p.name}
                    </Link>
                    <span className="num block text-xs text-doux">{p.reference}</span>
                  </div>
                  <StatusStamp domain="projet" status={p.status} />
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel as="section" className="p-5 md:col-span-2">
          <h2 className="mb-2 text-xl">Factures et règlements</h2>
          {clientInvoices.length === 0 ? (
            <p className="text-sm text-doux">Aucune facture pour ce client.</p>
          ) : (
            <>
              <ul className="divide-y divide-trait">
                {clientInvoices.map(({ invoice, payments }) => (
                  <li key={invoice.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <div>
                      <Link to={`/factures/${invoice.id}`} className="font-semibold hover:underline">
                        <span className="num">{invoice.number}</span>
                      </Link>
                      <span className="block text-xs text-doux">{invoice.label}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <StatusStamp domain="facture" status={invoiceStatus(invoice, payments)} />
                      <span className="num text-right text-sm">
                        {formatAr(invoice.amount)}
                        <span className="block text-xs text-doux">réglé {formatAr(confirmedPaid(payments))}</span>
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
              <dl className="mt-3 grid gap-px border-t-2 border-encre pt-3 text-sm sm:grid-cols-3">
                <div>
                  <dt className="text-doux">Facturé (factures émises)</dt>
                  <dd>
                    <MoneyCell value={account.billed} />
                  </dd>
                </div>
                <div>
                  <dt className="text-doux">Encaissé</dt>
                  <dd>
                    <MoneyCell value={account.paid} />
                  </dd>
                </div>
                <div>
                  <dt className="text-doux">Reste à encaisser</dt>
                  <dd>
                    <MoneyCell value={account.balance} strong />
                  </dd>
                </div>
              </dl>
            </>
          )}
        </Panel>
      </div>

      <ClientFormModal
        open={editOpen}
        onOpenChange={setEditOpen}
        client={client}
        onSaved={() => {
          show('Modifications enregistrées.')
          reload()
        }}
      />

      <Modal
        open={archiveOpen}
        onOpenChange={setArchiveOpen}
        title={client.archived ? 'Restaurer ce client ?' : 'Archiver ce client ?'}
        description={
          client.archived
            ? 'Il sera de nouveau proposé pour de nouveaux projets.'
            : 'Il ne sera plus proposé pour de nouveaux projets. Ses documents restent consultables.'
        }
        footer={
          <>
            <Button variant="quiet" onClick={() => setArchiveOpen(false)}>
              Annuler
            </Button>
            <Button loading={busy} onClick={toggleArchive}>
              {client.archived ? 'Restaurer' : 'Archiver'}
            </Button>
          </>
        }
      />
    </>
  )
}