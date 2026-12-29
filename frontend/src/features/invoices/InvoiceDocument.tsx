import { amountInWords } from '../../lib/amountInWords'
import { formatDate } from '../../lib/dates'
import { confirmedPaid } from '../../lib/invoices'
import { formatAr } from '../../lib/money'
import type { Client } from '../../types/client'
import type { Invoice, Payment } from '../../types/invoice'
import type { Organization } from '../../types/organization'
import type { Project } from '../../types/project'
import { PAYMENT_METHOD_LABEL } from './schema'

interface InvoiceDocumentProps {
  invoice: Invoice
  payments: readonly Payment[]
  project?: Project | null
  client?: Client | null
  organization: Organization
}

const TITLE = { acompte: 'Facture d’acompte', intermediaire: 'Facture intermédiaire', solde: 'Facture de solde' } as const

/** Document de facture. Présentation seule : tout vient de la facture et de ses paiements confirmés. */
export function InvoiceDocument({ invoice, payments, project, client, organization: org }: InvoiceDocumentProps) {
  const confirmed = payments.filter((p) => p.status === 'confirme').sort((a, b) => a.date.localeCompare(b.date))
  const paid = confirmedPaid(payments)
  const remaining = Math.max(invoice.amount - paid, 0)
  const notice =
    invoice.baseStatus === 'brouillon'
      ? 'Brouillon : document non contractuel, ne pas transmettre au client.'
      : invoice.baseStatus === 'annulee'
        ? 'Facture annulée.'
        : undefined

  return (
    <article
      className="print-doc mx-auto w-full max-w-[210mm] border border-trait bg-blanc p-6 text-sm text-encre md:p-12"
      aria-label={`Facture ${invoice.number}`}
    >
      {notice && <p className="print-keep mb-6 border border-ocre bg-ocre-pale px-3 py-2 text-sm font-semibold text-ocre">{notice}</p>}

      <header className="print-keep grid gap-6 border-b-2 border-encre pb-6 sm:grid-cols-2">
        <div>
          {org.logo && <img src={org.logo} alt="" className="mb-3 max-h-20 max-w-[14rem] object-contain" />}
          <p className="font-display text-xl font-extrabold" style={{ fontStretch: '88%' }}>
            {org.name}
          </p>
          <p className="mt-2 whitespace-pre-line">{org.address}</p>
          {org.phone && <p className="num">{org.phone}</p>}
          {org.email && <p>{org.email}</p>}
          {(org.nif || org.stat) && (
            <p className="mt-2 text-xs text-doux">
              {org.nif && <span className="num mr-3">NIF {org.nif}</span>}
              {org.stat && <span className="num">STAT {org.stat}</span>}
            </p>
          )}
        </div>
        <div className="sm:text-right">
          <p className="font-display text-3xl font-extrabold" style={{ fontStretch: '85%' }}>
            {TITLE[invoice.kind]}
          </p>
          <p className="num text-base font-semibold">{invoice.number}</p>
          <dl className="mt-2 space-y-0.5">
            <div>
              <dt className="inline text-doux">Émise le </dt>
              <dd className="inline">{invoice.issueDate ? formatDate(invoice.issueDate) : 'non émise'}</dd>
            </div>
            <div>
              <dt className="inline text-doux">Échéance </dt>
              <dd className="inline">{invoice.dueDate ? formatDate(invoice.dueDate) : 'à préciser'}</dd>
            </div>
          </dl>
        </div>
      </header>

      <section className="print-keep mt-6 grid gap-6 sm:grid-cols-2" aria-label="Client et projet">
        <div>
          <h2 className="mb-1 text-base">Client</h2>
          {client ? (
            <>
              <p className="font-semibold">{client.name}</p>
              {client.contactName && <p>{client.contactName}</p>}
              <p>{client.billingAddress}</p>
              {client.phone && <p className="num">{client.phone}</p>}
              {client.email && <p>{client.email}</p>}
            </>
          ) : (
            <p className="text-doux">Client non renseigné</p>
          )}
        </div>
        <div>
          <h2 className="mb-1 text-base">Projet</h2>
          {project ? (
            <>
              <p className="font-semibold">{project.name}</p>
              <p className="num text-xs text-doux">{project.reference}</p>
              <p>{project.siteAddress}</p>
            </>
          ) : (
            <p className="text-doux">Projet non renseigné</p>
          )}
        </div>
      </section>

      <section className="print-keep mt-6" aria-label="Détail de la facture">
        <div className="overflow-x-auto">
        <table className="table-base min-w-[34rem]">
          <thead>
            <tr>
              <th scope="col">Désignation</th>
              <th scope="col" className="text-right">
                Montant
              </th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                {invoice.label}
                <span className="block text-xs text-doux">
                  Devis {invoice.estimateNumber}, {invoice.estimateTitle}. Total du devis : <span className="num">{formatAr(invoice.estimateTotal)}</span>
                </span>
                {invoice.notes && <span className="mt-1 block whitespace-pre-line text-xs text-doux">{invoice.notes}</span>}
              </td>
              <td className="num whitespace-nowrap text-right">{formatAr(invoice.amount, { withCurrency: false })}</td>
            </tr>
          </tbody>
        </table>
        </div>
      </section>

      <section className="print-keep mt-6 flex justify-end" aria-label="Récapitulatif">
        <dl className="w-full max-w-sm divide-y divide-trait">
          <div className="flex justify-between gap-4 py-1.5">
            <dt className="text-doux">Montant de la facture</dt>
            <dd className="num">{formatAr(invoice.amount)}</dd>
          </div>
          <div className="flex justify-between gap-4 py-1.5">
            <dt className="text-doux">Déjà réglé</dt>
            <dd className="num">{formatAr(paid)}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-4 border-t-2 border-encre pt-3">
            <dt className="font-semibold">Reste à payer</dt>
            <dd className="num text-xl font-semibold text-chantier">{formatAr(remaining)}</dd>
          </div>
        </dl>
      </section>
      <p className="mt-1 text-right text-xs text-doux">
        Montants en Ariary (Ar). {remaining === 0 && invoice.baseStatus === 'emise' ? 'Facture acquittée.' : ''}
      </p>
      <p className="print-keep mt-4">
        Arrêtée la présente facture à la somme de <span className="font-semibold">{amountInWords(invoice.amount)}</span>.
      </p>

      {/* Inutile sur une facture soldée, annulée ou pas encore émise. */}
      {org.paymentInstructions && remaining > 0 && invoice.baseStatus === 'emise' && (
        <section className="print-keep mt-6 border border-trait p-4" aria-label="Modalités de règlement">
          <h2 className="mb-1 text-base">Modalités de règlement</h2>
          <p className="whitespace-pre-line">{org.paymentInstructions}</p>
          <p className="mt-2">
            Référence à indiquer : <span className="font-semibold">{invoice.number}</span>
          </p>
        </section>
      )}

      {confirmed.length > 0 && (
        <section className="print-keep mt-6" aria-label="Règlements">
          <h2 className="mb-2 text-base">Règlements reçus</h2>
          <div className="overflow-x-auto">
          <table className="table-base min-w-[28rem]">
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Mode</th>
                <th scope="col">Référence</th>
                <th scope="col" className="text-right">
                  Montant
                </th>
              </tr>
            </thead>
            <tbody>
              {confirmed.map((p) => (
                <tr key={p.id}>
                  <td>{formatDate(p.date)}</td>
                  <td>{PAYMENT_METHOD_LABEL[p.method]}</td>
                  <td className="num">{p.reference ?? '—'}</td>
                  <td className="num whitespace-nowrap text-right">{formatAr(p.amount, { withCurrency: false })}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </section>
      )}

      <footer className="print-keep mt-8 border-t border-trait pt-3 text-center text-xs text-doux">
        <p>
          {org.name}
          {org.phone ? ` · ${org.phone}` : ''}
          {org.email ? ` · ${org.email}` : ''}
        </p>
        {org.footerNote && <p className="mt-1 whitespace-pre-line">{org.footerNote}</p>}
      </footer>
    </article>
  )
}