import { amountInWords } from '../../lib/amountInWords'
import { formatDate } from '../../lib/dates'
import { formatAr } from '../../lib/money'
import type { Client } from '../../types/client'
import type { Invoice, Payment } from '../../types/invoice'
import type { Organization } from '../../types/organization'
import { PAYMENT_METHOD_LABEL } from './schema'

interface ReceiptDocumentProps {
  invoice: Invoice
  payment: Payment
  receipt: { number: string; balanceAfter: number }
  client?: Client | null
  organization: Organization
}

/** Reçu de paiement : atteste un paiement confirmé et le reste à payer qui en découle. */
export function ReceiptDocument({ invoice, payment, receipt, client, organization: org }: ReceiptDocumentProps) {
  return (
    <article
      className="print-doc mx-auto w-full max-w-[210mm] border border-trait bg-blanc p-6 text-sm text-encre md:p-12"
      aria-label={`Reçu ${receipt.number}`}
    >
      <header className="print-keep grid gap-6 border-b-2 border-encre pb-6 sm:grid-cols-2">
        <div>
          {org.logo && <img src={org.logo} alt="" className="mb-3 max-h-20 max-w-[14rem] object-contain" />}
          <p className="font-display text-xl font-extrabold" style={{ fontStretch: '88%' }}>
            {org.name}
          </p>
          <p className="mt-2 whitespace-pre-line">{org.address}</p>
          {org.phone && <p className="num">{org.phone}</p>}
          {org.email && <p>{org.email}</p>}
        </div>
        <div className="sm:text-right">
          <p className="font-display text-3xl font-extrabold" style={{ fontStretch: '85%' }}>
            Reçu de paiement
          </p>
          <p className="num text-base font-semibold">{receipt.number}</p>
          <p className="mt-2">
            <span className="text-doux">Date du paiement </span>
            {formatDate(payment.date)}
          </p>
        </div>
      </header>

      <section className="print-keep mt-8 space-y-4 text-base" aria-label="Paiement reçu">
        <p>
          Reçu de <span className="font-semibold">{client?.name ?? 'client non renseigné'}</span> la somme de
        </p>
        <p className="num text-3xl font-semibold text-chantier">{formatAr(payment.amount)}</p>
        <p>Soit {amountInWords(payment.amount)}.</p>
        <dl className="divide-y divide-trait text-sm">
          <div className="flex justify-between gap-4 py-2">
            <dt className="text-doux">Mode de paiement</dt>
            <dd>{PAYMENT_METHOD_LABEL[payment.method]}</dd>
          </div>
          {payment.reference && (
            <div className="flex justify-between gap-4 py-2">
              <dt className="text-doux">Référence</dt>
              <dd className="num">{payment.reference}</dd>
            </div>
          )}
          <div className="flex justify-between gap-4 py-2">
            <dt className="text-doux">Facture réglée</dt>
            <dd>
              <span className="num">{invoice.number}</span>, {invoice.label}
            </dd>
          </div>
          <div className="flex justify-between gap-4 py-2">
            <dt className="text-doux">Montant de la facture</dt>
            <dd className="num">{formatAr(invoice.amount)}</dd>
          </div>
          <div className="flex justify-between gap-4 py-2 font-semibold">
            <dt>Reste à payer après ce paiement</dt>
            <dd className="num">{formatAr(Math.max(receipt.balanceAfter, 0))}</dd>
          </div>
        </dl>
      </section>

      <section className="print-keep mt-10 grid grid-cols-2 gap-6" aria-label="Signature">
        <div className="h-32 border border-trait p-3 text-xs text-doux">Pour l’entreprise, nom et signature</div>
        <div />
      </section>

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