import type { Ariary } from '../lib/money'

export type InvoiceKind = 'acompte' | 'intermediaire' | 'solde'

/**
 * Statut enregistré. « Payée », « partiellement payée » et « échue » se déduisent
 * des paiements confirmés et de l'échéance : on ne les stocke pas, pour qu'ils ne se contredisent jamais.
 */
export type InvoiceBaseStatus = 'brouillon' | 'emise' | 'annulee'

export interface Invoice {
  id: string
  /** Numéro unique, généré par le système (F-2026-001). */
  number: string
  projectId: string
  /** Devis accepté facturé, et instantané de ses références au moment de la facture. */
  estimateId: string
  estimateNumber: string
  estimateTitle: string
  versionId: string
  estimateTotal: Ariary
  kind: InvoiceKind
  label: string
  /** Montant à payer, en Ariary. La ventilation des taxes reste à définir avec un professionnel. */
  amount: Ariary
  issueDate?: string
  dueDate?: string
  notes?: string
  baseStatus: InvoiceBaseStatus
  createdAt: string
  createdBy: string
  isDemo: boolean
}

export type PaymentMethod = 'especes' | 'virement' | 'cheque' | 'mobile_money'

/** Annexe B : en attente, confirmé, rejeté, remboursé. */
export type PaymentStatus = 'en_attente' | 'confirme' | 'rejete' | 'rembourse'

export interface Payment {
  id: string
  invoiceId: string
  amount: Ariary
  /** AAAA-MM-JJ */
  date: string
  method: PaymentMethod
  reference?: string
  note?: string
  status: PaymentStatus
  recordedBy: string
  recordedAt: string
}

export interface InvoiceRow {
  invoice: Invoice
  payments: Payment[]
}

export interface InvoiceCreateInput {
  estimateId: string
  kind: InvoiceKind
  amount: Ariary
  label?: string
  notes?: string
}

export interface InvoiceUpdateInput {
  label: string
  amount: Ariary
  issueDate?: string
  dueDate?: string
  notes?: string
}

export interface PaymentInput {
  amount: Ariary
  date: string
  method: PaymentMethod
  reference?: string
  note?: string
  status: 'confirme' | 'en_attente'
}


/** Contrat commun au service simulé et au service qui parle à l'API Laravel. */
export interface InvoicesService {
  list(): Promise<InvoiceRow[]>
  get(id: string): Promise<InvoiceRow | null>
  /** Crée une facture en brouillon sur un devis accepté, sans jamais dépasser le montant du devis. */
  create(input: InvoiceCreateInput): Promise<Invoice>
  /** Seul un brouillon est modifiable. */
  update(id: string, input: InvoiceUpdateInput): Promise<Invoice>
  emit(id: string): Promise<Invoice>
  cancel(id: string): Promise<Invoice>
  addPayment(invoiceId: string, input: PaymentInput): Promise<Payment>
  setPaymentStatus(paymentId: string, status: PaymentStatus): Promise<Payment>
  /** Montant déjà facturé pour un devis, hors factures annulées. */
  invoicedFor(estimateId: string): Promise<number>
}