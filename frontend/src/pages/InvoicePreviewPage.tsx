import { useEffect } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Printer } from 'lucide-react'
import { Alert, Button, Panel } from '../components/ui'
import { InvoiceDocument } from '../features/invoices/InvoiceDocument'
import { ReceiptDocument } from '../features/invoices/ReceiptDocument'
import { useAsyncData } from '../hooks/useAsyncData'
import { receiptInfo } from '../lib/invoices'
import { clientsService } from '../services/clients'
import { invoicesService } from '../services/invoices'
import { organizationService } from '../services/organization'
import { projectsService } from '../services/projects'

/** Aperçu imprimable d'une facture, ou d'un reçu de paiement quand l'adresse contient /recu/:paymentId. */
export default function InvoicePreviewPage() {
  const { invoiceId = '', paymentId } = useParams()
  const row = useAsyncData(() => invoicesService.get(invoiceId), [invoiceId])
  const organization = useAsyncData(() => organizationService.get(), [])
  const project = useAsyncData(
    () => (row.data ? projectsService.get(row.data.invoice.projectId) : Promise.resolve(null)),
    [row.data?.invoice.projectId],
  )
  const client = useAsyncData(
    () => (project.data ? clientsService.get(project.data.clientId) : Promise.resolve(null)),
    [project.data?.clientId],
  )

  const data = row.data
  const payment = data && paymentId ? data.payments.find((p) => p.id === paymentId) : undefined
  const receipt = data && payment ? receiptInfo(data.invoice, data.payments, payment) : undefined

  // Le nom du fichier PDF proposé par le navigateur reprend le titre de la page.
  useEffect(() => {
    if (!data) return
    const previous = document.title
    document.title = receipt ? `Reçu ${receipt.number}` : `Facture ${data.invoice.number}`
    return () => {
      document.title = previous
    }
  }, [data, receipt])

  if (row.error || organization.error) {
    return (
      <Panel className="p-6">
        <p className="text-sm font-medium text-brique">Le document n’a pas pu être chargé : {row.error ?? organization.error}</p>
        <Button
          variant="secondary"
          className="mt-3"
          onClick={() => {
            row.reload()
            organization.reload()
          }}
        >
          Réessayer
        </Button>
      </Panel>
    )
  }

  if (data === null) {
    return (
      <Panel className="p-6">
        <h1 className="text-xl md:text-3xl">Facture introuvable</h1>
        <Link to="/factures" className="btn-primary mt-4">
          Retour aux factures
        </Link>
      </Panel>
    )
  }

  if (!data || !organization.data) return <p className="text-sm text-doux">Préparation du document…</p>

  const isReceipt = Boolean(paymentId)

  return (
    <>
      <div className="mb-6 print:!hidden">
        <Link to={`/factures/${data.invoice.id}`} className="mb-4 inline-flex min-h-touch items-center gap-1 text-sm text-doux hover:text-encre">
          <ArrowLeft size={16} aria-hidden /> Retour à la facture
        </Link>
        <Panel cote className="flex flex-wrap items-center justify-between gap-4 p-5">
          <p className="text-xs text-doux">
            Dans la fenêtre d’impression, choisissez « Enregistrer au format PDF ». Le profil de l’entreprise se règle dans Paramètres.
          </p>
          <Button onClick={() => window.print()} disabled={isReceipt && !receipt}>
            <Printer size={16} aria-hidden /> Imprimer ou enregistrer en PDF
          </Button>
        </Panel>
      </div>

      {isReceipt ? (
        payment && receipt ? (
          <ReceiptDocument invoice={data.invoice} payment={payment} receipt={receipt} client={client.data} organization={organization.data} />
        ) : (
          <Alert tone="erreur">Aucun reçu : seul un paiement confirmé donne lieu à un reçu.</Alert>
        )
      ) : (
        <InvoiceDocument invoice={data.invoice} payments={data.payments} project={project.data} client={client.data} organization={organization.data} />
      )}
    </>
  )
}