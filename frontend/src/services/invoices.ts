/**
 * Service Factures et paiements : simulé en mémoire, ou branché sur l'API Laravel (/api/v1/invoices, /payments)
 * quand VITE_API_URL est renseignée. Même contrat dans les deux cas. Les identifiants de démonstration sont ceux du
 * seeder Laravel (DemoInvoicesSeeder). Le service simulé applique ici les règles que fait respecter le serveur.
 */
import { acceptedVersion, checkBeforeEmit, committedPaid, findDuplicatePayment, invoicedAmount, PAYMENT_TRANSITIONS, remainingToInvoice, validateInvoiceAmount } from '../lib/invoices'
import { versionTotals } from '../lib/estimates'
import { canAcceptPayment } from '../lib/money'
import type { Invoice, InvoiceCreateInput, InvoiceKind, InvoiceRow, InvoicesService, InvoiceUpdateInput, Payment, PaymentInput, PaymentStatus } from '../types/invoice'
import { apiInvoicesService } from './api/apiInvoices'
import { isApiMode } from './api/httpClient'
import { estimatesService } from './estimates'
import { auditService } from './audit'
import { projectsService } from './projects'
import { assertCan, session } from './session'

const delay = (ms = 250) => new Promise<void>((resolve) => window.setTimeout(resolve, ms))
const today = () => new Date().toISOString().slice(0, 10)
const CURRENT_USER = 'Utilisateur démo'

const KIND_LABEL: Record<InvoiceKind, string> = {
  acompte: 'Acompte',
  intermediaire: 'Facture intermédiaire',
  solde: 'Solde',
}

const base = {
  projectId: 'd3a20000-0000-4000-8000-000000000003',
  estimateId: 'd3ad0000-0000-4000-8000-000000000003',
  estimateNumber: 'D-2026-003',
  estimateTitle: 'Rénovation maison Tanambao',
  versionId: 'd3ae0000-0000-4000-8000-000000000031',
  estimateTotal: 9823000,
  createdBy: 'Njaka Rabe',
  isDemo: true,
}

let invoices: Invoice[] = [
  {
    ...base,
    id: 'd3b10000-0000-4000-8000-000000000001',
    number: 'F-2026-001',
    kind: 'acompte',
    label: 'Acompte de 30 % sur le devis D-2026-003',
    amount: 2946900,
    issueDate: '2026-11-06',
    dueDate: '2026-11-30',
    baseStatus: 'emise',
    createdAt: '2026-11-06',
  },
  {
    ...base,
    id: 'd3b10000-0000-4000-8000-000000000002',
    number: 'F-2026-002',
    kind: 'intermediaire',
    label: 'Facture intermédiaire n° 1, toiture',
    amount: 3000000,
    issueDate: '2026-11-12',
    dueDate: '2026-11-19',
    baseStatus: 'emise',
    createdAt: '2026-11-12',
  },
  {
    ...base,
    id: 'd3b10000-0000-4000-8000-000000000003',
    number: 'F-2026-003',
    kind: 'solde',
    label: 'Solde du devis D-2026-003',
    amount: 3876100,
    baseStatus: 'brouillon',
    createdAt: '2026-11-18',
  },
]

let payments: Payment[] = [
  {
    id: 'd3b20000-0000-4000-8000-000000000001',
    invoiceId: 'd3b10000-0000-4000-8000-000000000001',
    amount: 2946900,
    date: '2026-11-10',
    method: 'virement',
    reference: 'VIR-0001',
    status: 'confirme',
    recordedBy: 'Njaka Rabe',
    recordedAt: '2026-11-10',
  },
  {
    id: 'd3b20000-0000-4000-8000-000000000002',
    invoiceId: 'd3b10000-0000-4000-8000-000000000002',
    amount: 1000000,
    date: '2026-11-15',
    method: 'mobile_money',
    reference: 'MM-0457',
    status: 'confirme',
    recordedBy: 'Njaka Rabe',
    recordedAt: '2026-11-15',
  },
]

const row = (i: Invoice): InvoiceRow => ({ invoice: i, payments: payments.filter((p) => p.invoiceId === i.id) })

/** Un compte « client » ne voit que les factures émises de ses projets, jamais un brouillon. */
async function restrictForClient(list: Invoice[]): Promise<Invoice[]> {
  if (session.get()?.role !== 'client') return list
  const ownProjects = new Set((await projectsService.list({ includeArchived: true })).map((p) => p.id))
  return list.filter((i) => ownProjects.has(i.projectId) && i.baseStatus !== 'brouillon')
}

function findInvoice(id: string): Invoice {
  const inv = invoices.find((i) => i.id === id)
  if (!inv) throw new Error('Facture introuvable')
  return inv
}

function saveInvoice(updated: Invoice): Invoice {
  invoices = invoices.map((i) => (i.id === updated.id ? updated : i))
  return updated
}

const mockInvoicesService: InvoicesService = {
  async list(): Promise<InvoiceRow[]> {
    await delay()
    const visible = await restrictForClient([...invoices])
    return visible.sort((a, b) => b.number.localeCompare(a.number)).map(row)
  },

  async get(id: string): Promise<InvoiceRow | null> {
    await delay(150)
    const found = invoices.find((i) => i.id === id)
    const inv = found ? (await restrictForClient([found]))[0] : undefined
    return inv ? row(inv) : null
  },

  /** Crée une facture en brouillon sur un devis accepté, sans jamais dépasser le montant du devis. */
  async create(input: InvoiceCreateInput): Promise<Invoice> {
    assertCan('creer', 'invoices')
    const estimate = await estimatesService.get(input.estimateId)
    if (!estimate) throw new Error('Devis introuvable.')
    const version = acceptedVersion(estimate)
    if (!version) throw new Error('Seul un devis accepté peut être facturé.')

    await delay()
    const total = versionTotals(version).total
    const remaining = remainingToInvoice(total, invoices, estimate.id)
    const valid = validateInvoiceAmount(input.amount, remaining)
    if (!valid.ok) throw new Error(valid.error)
    if (input.kind === 'solde' && input.amount !== remaining) throw new Error('Le solde doit couvrir tout ce qu’il reste à facturer.')

    const year = new Date().getFullYear()
    const count = invoices.filter((i) => i.number.startsWith(`F-${year}-`)).length + 1
    const invoice: Invoice = {
      id: crypto.randomUUID(),
      number: `F-${year}-${String(count).padStart(3, '0')}`,
      projectId: estimate.projectId,
      estimateId: estimate.id,
      estimateNumber: estimate.number,
      estimateTitle: estimate.title,
      versionId: version.id,
      estimateTotal: total,
      kind: input.kind,
      label: input.label?.trim() || `${KIND_LABEL[input.kind]} sur le devis ${estimate.number}`,
      amount: input.amount,
      notes: input.notes,
      baseStatus: 'brouillon',
      createdAt: today(),
      createdBy: CURRENT_USER,
      isDemo: false,
    }
    invoices = [...invoices, invoice]
    return invoice
  },

  /** Seul un brouillon est modifiable. */
  async update(id: string, input: InvoiceUpdateInput): Promise<Invoice> {
    assertCan('modifier', 'invoices')
    await delay()
    const inv = findInvoice(id)
    if (inv.baseStatus !== 'brouillon') throw new Error('Une facture émise ne peut plus être modifiée.')
    const remaining = remainingToInvoice(inv.estimateTotal, invoices, inv.estimateId, inv.id)
    const valid = validateInvoiceAmount(input.amount, remaining)
    if (!valid.ok) throw new Error(valid.error)
    if (inv.kind === 'solde' && input.amount !== remaining) throw new Error('Le solde doit couvrir tout ce qu’il reste à facturer.')
    return saveInvoice({ ...inv, ...input, label: input.label.trim() })
  },

  async emit(id: string): Promise<Invoice> {
    assertCan('valider', 'invoices')
    await delay()
    const inv = findInvoice(id)
    if (inv.baseStatus !== 'brouillon') throw new Error('Cette facture n’est pas un brouillon.')
    const candidate = { ...inv, issueDate: inv.issueDate ?? today() }
    const problems = checkBeforeEmit(candidate)
    if (problems.length) throw new Error(`La facture n’est pas prête : ${problems.join(' ')}`)
    const emitted = saveInvoice({ ...candidate, baseStatus: 'emise' })
    auditService.record('facture.emise', `Facture ${emitted.number} émise`, emitted.number)
    return emitted
  },

  /** Une facture qui a reçu des paiements ne s'annule pas : elle demanderait un avoir (non géré ici). */
  async cancel(id: string): Promise<Invoice> {
    assertCan('valider', 'invoices')
    await delay()
    const inv = findInvoice(id)
    if (inv.baseStatus === 'annulee') throw new Error('Cette facture est déjà annulée.')
    if (payments.some((p) => p.invoiceId === id && (p.status === 'confirme' || p.status === 'en_attente'))) {
      throw new Error('Cette facture a des paiements enregistrés : elle ne peut pas être annulée sans avoir.')
    }
    const cancelled = saveInvoice({ ...inv, baseStatus: 'annulee' })
    auditService.record('facture.annulee', `Facture ${cancelled.number} annulée`, cancelled.number)
    return cancelled
  },

  async addPayment(invoiceId: string, input: PaymentInput): Promise<Payment> {
    assertCan('creer', 'payments')
    await delay()
    const inv = findInvoice(invoiceId)
    if (inv.baseStatus !== 'emise') throw new Error('On ne peut enregistrer un paiement que sur une facture émise.')
    const existing = payments.filter((p) => p.invoiceId === invoiceId)

    const check = canAcceptPayment(inv.amount, committedPaid(existing), input.amount)
    if (!check.ok) throw new Error(check.error)
    if (findDuplicatePayment(existing, input)) {
      throw new Error('Un paiement identique (montant, date, mode et référence) existe déjà sur cette facture.')
    }

    const payment: Payment = { ...input, id: crypto.randomUUID(), invoiceId, recordedBy: CURRENT_USER, recordedAt: today() }
    payments = [...payments, payment]
    auditService.record('paiement.enregistre', `Paiement de ${input.amount} Ar enregistré sur la facture ${inv.number}`, inv.number)
    return payment
  },

  async setPaymentStatus(paymentId: string, status: PaymentStatus): Promise<Payment> {
    assertCan('valider', 'payments')
    await delay()
    const p = payments.find((x) => x.id === paymentId)
    if (!p) throw new Error('Paiement introuvable')
    if (!PAYMENT_TRANSITIONS[p.status].includes(status)) throw new Error('Ce changement de statut n’est pas autorisé.')
    const updated = { ...p, status }
    payments = payments.map((x) => (x.id === paymentId ? updated : x))
    auditService.record('paiement.statut', `Paiement passé au statut « ${status} »`, paymentId)
    return updated
  },

  /** Montant déjà facturé pour un devis, hors factures annulées. */
  async invoicedFor(estimateId: string): Promise<number> {
    await delay(100)
    return invoicedAmount(invoices, estimateId)
  },
}

/** Serveur Laravel si VITE_API_URL est renseignée, sinon service simulé en mémoire. */
export const invoicesService: InvoicesService = isApiMode ? apiInvoicesService : mockInvoicesService