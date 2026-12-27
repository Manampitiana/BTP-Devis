/**
 * Règles de facturation et de paiement. Logique pure.
 * Le serveur Laravel restera l'autorité : ces règles servent à l'aperçu et aux messages clairs.
 */
import type { Estimate, EstimateVersion } from '../types/estimate'
import type { Invoice, Payment, PaymentStatus } from '../types/invoice'
import { versionTotals } from './estimates'
import { sum, type Ariary } from './money'
import { todayIso } from './pricing'
import { err, ok, type Result } from './result'

export type InvoiceDisplayStatus = 'brouillon' | 'emise' | 'partiellement_payee' | 'payee' | 'echue' | 'annulee'

/** Version acceptée du devis (la plus récente). Seul un devis accepté peut être facturé. */
export const acceptedVersion = (e: Estimate): EstimateVersion | undefined =>
  [...e.versions].reverse().find((v) => v.status === 'accepte')

export const acceptedTotal = (e: Estimate): Ariary | undefined => {
  const v = acceptedVersion(e)
  return v ? versionTotals(v).total : undefined
}

// ---------------------------------------------------------------------------
// Paiements
// ---------------------------------------------------------------------------

/** Montant réellement encaissé : seuls les paiements confirmés comptent. */
export const confirmedPaid = (payments: readonly Payment[]): Ariary =>
  sum(payments.filter((p) => p.status === 'confirme').map((p) => p.amount))

/** Montant déjà engagé (confirmé ou en attente) : sert à empêcher de dépasser le solde. */
export const committedPaid = (payments: readonly Payment[]): Ariary =>
  sum(payments.filter((p) => p.status === 'confirme' || p.status === 'en_attente').map((p) => p.amount))

export const PAYMENT_TRANSITIONS: Record<PaymentStatus, readonly PaymentStatus[]> = {
  en_attente: ['confirme', 'rejete'],
  confirme: ['rembourse'],
  rejete: [],
  rembourse: [],
}

/** Cherche un paiement identique déjà enregistré (même montant, date, mode et référence). */
export function findDuplicatePayment(
  payments: readonly Payment[],
  candidate: { amount: Ariary; date: string; method: string; reference?: string },
): Payment | undefined {
  const ref = (candidate.reference ?? '').trim().toLowerCase()
  return payments.find(
    (p) =>
      p.status !== 'rejete' &&
      p.amount === candidate.amount &&
      p.date === candidate.date &&
      p.method === candidate.method &&
      (p.reference ?? '').trim().toLowerCase() === ref,
  )
}

// ---------------------------------------------------------------------------
// Statut d'une facture
// ---------------------------------------------------------------------------

export function invoiceStatus(
  invoice: Pick<Invoice, 'baseStatus' | 'amount' | 'dueDate'>,
  payments: readonly Payment[],
  today: string = todayIso(),
): InvoiceDisplayStatus {
  if (invoice.baseStatus === 'annulee') return 'annulee'
  if (invoice.baseStatus === 'brouillon') return 'brouillon'
  const paid = confirmedPaid(payments)
  if (paid >= invoice.amount) return 'payee'
  if (invoice.dueDate && invoice.dueDate < today) return 'echue'
  return paid > 0 ? 'partiellement_payee' : 'emise'
}

// ---------------------------------------------------------------------------
// Montants à facturer
// ---------------------------------------------------------------------------

/** Total déjà facturé pour un devis (hors factures annulées, et hors la facture éventuellement exclue). */
export const invoicedAmount = (invoices: readonly Invoice[], estimateId: string, exceptId?: string): Ariary =>
  sum(invoices.filter((i) => i.estimateId === estimateId && i.baseStatus !== 'annulee' && i.id !== exceptId).map((i) => i.amount))

export const remainingToInvoice = (total: Ariary, invoices: readonly Invoice[], estimateId: string, exceptId?: string): Ariary =>
  total - invoicedAmount(invoices, estimateId, exceptId)

export function validateInvoiceAmount(amount: Ariary, remaining: Ariary): Result<Ariary> {
  if (!Number.isInteger(amount) || amount <= 0) return err('Le montant doit être un entier positif.')
  if (amount > remaining) return err('Le montant dépasse ce qu’il reste à facturer sur le devis.')
  return ok(amount)
}

export function checkBeforeEmit(inv: Pick<Invoice, 'amount' | 'label' | 'issueDate' | 'dueDate'>): string[] {
  const problems: string[] = []
  if (!(inv.amount > 0)) problems.push('Le montant doit être supérieur à 0.')
  if (inv.label.trim().length < 2) problems.push('Le libellé est manquant.')
  if (!inv.dueDate) problems.push('Indiquez la date d’échéance.')
  if (inv.issueDate && inv.dueDate && inv.dueDate < inv.issueDate) problems.push('L’échéance ne peut pas précéder la date d’émission.')
  return problems
}

// ---------------------------------------------------------------------------
// Reçus et état de compte
// ---------------------------------------------------------------------------

const confirmedSorted = (payments: readonly Payment[]): Payment[] =>
  payments
    .filter((p) => p.status === 'confirme')
    .sort((a, b) => a.date.localeCompare(b.date) || a.recordedAt.localeCompare(b.recordedAt) || a.id.localeCompare(b.id))

/** Numéro de reçu et reste à payer après ce paiement. Seuls les paiements confirmés ont un reçu. */
export function receiptInfo(invoice: Invoice, payments: readonly Payment[], payment: Payment): { number: string; balanceAfter: Ariary } | undefined {
  const sorted = confirmedSorted(payments)
  const index = sorted.findIndex((p) => p.id === payment.id)
  if (index < 0) return undefined
  return {
    number: `R-${invoice.number.replace(/^F-/, '')}-${index + 1}`,
    balanceAfter: invoice.amount - sum(sorted.slice(0, index + 1).map((p) => p.amount)),
  }
}

/** État de compte : facturé (factures émises), encaissé et reste à encaisser. */
export function accountSummary(rows: ReadonlyArray<{ invoice: Invoice; payments: readonly Payment[] }>) {
  const live = rows.filter((r) => r.invoice.baseStatus === 'emise')
  const billed = sum(live.map((r) => r.invoice.amount))
  const paid = sum(live.map((r) => confirmedPaid(r.payments)))
  return { billed, paid, balance: billed - paid }
}