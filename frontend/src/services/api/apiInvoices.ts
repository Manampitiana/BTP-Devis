/**
 * Factures et paiements via l'API Laravel. Mêmes signatures que le service simulé.
 *
 * Le serveur est la référence : il attribue les numéros (F-AAAA-NNN) et les identifiants, plafonne le total des
 * factures au montant du devis accepté, refuse tout dépassement du solde d'une facture et tout doublon de paiement,
 * contrôle les statuts et filtre ce que chaque profil voit (un compte « client » ne reçoit que les factures émises
 * de ses projets). Ce que le navigateur envoie : la saisie. Jamais un numéro, un statut de facture ni les références
 * du devis. Le statut « payée / échue » n'est pas stocké : il se déduit (lib/invoices.ts).
 */
import { invoicedAmount } from '../../lib/invoices'
import type { Invoice, InvoiceRow, InvoicesService, Payment } from '../../types/invoice'
import { api, ApiError } from './httpClient'

const invoicePath = (id: string) => `/invoices/${encodeURIComponent(id)}`

export const apiInvoicesService: InvoicesService = {
  async list() {
    const res = await api.get<{ data: InvoiceRow[] }>('/invoices')
    return res.data
  },

  /** Introuvable, ou hors de portée du profil (brouillon pour un client) : null, le serveur répond 404 dans les deux cas. */
  async get(id) {
    try {
      const res = await api.get<{ data: InvoiceRow }>(invoicePath(id))
      return res.data
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null
      throw e
    }
  },

  async create(input) {
    const res = await api.post<{ data: Invoice }>('/invoices', {
      estimateId: input.estimateId,
      kind: input.kind,
      amount: input.amount,
      label: input.label,
      notes: input.notes,
    })
    return res.data
  },

  /** Contenu envoyé d'un bloc : une date omise est effacée. */
  async update(id, input) {
    const res = await api.put<{ data: Invoice }>(invoicePath(id), {
      label: input.label,
      amount: input.amount,
      issueDate: input.issueDate,
      dueDate: input.dueDate,
      notes: input.notes,
    })
    return res.data
  },

  async emit(id) {
    const res = await api.post<{ data: Invoice }>(`${invoicePath(id)}/emit`, {})
    return res.data
  },

  async cancel(id) {
    const res = await api.post<{ data: Invoice }>(`${invoicePath(id)}/cancel`, {})
    return res.data
  },

  async addPayment(invoiceId, input) {
    const res = await api.post<{ data: Payment }>(`${invoicePath(invoiceId)}/payments`, {
      amount: input.amount,
      date: input.date,
      method: input.method,
      reference: input.reference,
      note: input.note,
      status: input.status,
    })
    return res.data
  },

  async setPaymentStatus(paymentId, status) {
    const res = await api.patch<{ data: Payment }>(`/payments/${encodeURIComponent(paymentId)}/status`, { status })
    return res.data
  },

  /** Total déjà facturé d'un devis : somme des factures visibles, hors annulées (le plafond, lui, est contrôlé par le serveur). */
  async invoicedFor(estimateId) {
    const rows = await this.list()
    return invoicedAmount(rows.map((r) => r.invoice), estimateId)
  },
}