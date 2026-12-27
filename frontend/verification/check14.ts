// Vérifie le service Factures et paiements branché sur l'API Laravel (apiInvoices) avec un faux serveur : adresses, corps envoyés
// (jamais un numéro ni un statut), formes de réponse, 404 → null, erreurs en français, total déjà facturé. Aucun vrai réseau.
;(globalThis as any).window = globalThis
;(globalThis as any).sessionStorage = { _s: {} as Record<string, string>, getItem(k: string) { return this._s[k] ?? null }, setItem(k: string, v: string) { this._s[k] = v }, removeItem(k: string) { delete this._s[k] } }
import { ApiError, configureApi, tokenStore } from '../src/services/api/httpClient'
import { apiInvoicesService } from '../src/services/api/apiInvoices'
import type { Invoice, InvoiceRow } from '../src/types/invoice'

let fails = 0
const eq = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) fails++
  console.log(ok ? 'OK  ' : 'FAIL', label, ok ? '' : `\n     obtenu ${JSON.stringify(got)}\n     attendu ${JSON.stringify(want)}`)
}

interface Call { method: string; url: string; auth: string | null; body: unknown }
const calls: Call[] = []
type Handler = (call: Call) => { status: number; body?: unknown } | 'network'
let handler: Handler = () => ({ status: 200, body: {} })
const last = () => calls[calls.length - 1]

configureApi({
  baseUrl: 'http://api.test/api/v1',
  fetchImpl: (async (input: any, init: any) => {
    const headers = (init.headers ?? {}) as Record<string, string>
    const call: Call = { method: init.method, url: String(input), auth: headers.Authorization ?? null, body: init.body ? JSON.parse(init.body) : undefined }
    calls.push(call)
    const out = handler(call)
    if (out === 'network') throw new TypeError('fetch failed')
    return new Response(out.body === undefined ? null : JSON.stringify(out.body), { status: out.status })
  }) as typeof fetch,
})
tokenStore.set('tok-1')

const refused = async (label: string, fn: () => Promise<unknown>, status: number, message?: string) => {
  try { await fn(); eq(label, 'autorisé', 'refusé') } catch (e) {
    const err = e as ApiError
    eq(label, [err instanceof ApiError, err.status, message === undefined ? true : err.message === message], [true, status, true])
  }
}
const DENIED = 'Accès refusé : votre profil n’a pas le droit d’effectuer cette action.'
const BASE = 'http://api.test/api/v1'


const I1 = 'd3b10000-0000-4000-8000-000000000001'
const P1 = 'd3b20000-0000-4000-8000-000000000001'
const E3 = 'd3ad0000-0000-4000-8000-000000000003'

const invoice: Invoice = {
  id: I1, number: 'F-2026-001', projectId: 'd3a20000-0000-4000-8000-000000000003', estimateId: E3, estimateNumber: 'D-2026-003',
  estimateTitle: 'Rénovation maison Tanambao', versionId: 'd3ae0000-0000-4000-8000-000000000031', estimateTotal: 9823000, kind: 'acompte',
  label: 'Acompte', amount: 2946900, issueDate: '2026-11-06', dueDate: '2026-11-30', baseStatus: 'emise', createdAt: '2026-11-06', createdBy: 'Njaka Rabe', isDemo: true,
}
const row: InvoiceRow = { invoice, payments: [{ id: P1, invoiceId: I1, amount: 2946900, date: '2026-11-10', method: 'virement', reference: 'VIR-0001', status: 'confirme', recordedBy: 'Njaka Rabe', recordedAt: '2026-11-10' }] }

async function main() {
  // --- lecture ---
  handler = () => ({ status: 200, body: { data: [row] } })
  const list = await apiInvoicesService.list()
  eq('liste : adresse et jeton', [last().method, last().url, last().auth], ['GET', `${BASE}/invoices`, 'Bearer tok-1'])
  eq('liste : une ligne avec ses paiements', [list[0].invoice.number, list[0].payments.length], ['F-2026-001', 1])

  handler = () => ({ status: 200, body: { data: row } })
  eq('détail : contenu', (await apiInvoicesService.get(I1))?.invoice.id, I1)
  eq('détail : adresse', last().url, `${BASE}/invoices/${I1}`)
  handler = () => ({ status: 404, body: { message: 'Not found' } })
  eq('détail : 404 → null (brouillon pour un client, ou hors périmètre)', await apiInvoicesService.get(I1), null)
  handler = () => ({ status: 500, body: {} })
  await refused('détail : une erreur serveur reste une erreur', () => apiInvoicesService.get(I1), 500)

  // --- création et modification : la saisie seulement ---
  handler = () => ({ status: 201, body: { data: invoice } })
  await apiInvoicesService.create({ estimateId: E3, kind: 'acompte', amount: 2946900, label: 'Acompte', notes: undefined })
  eq('création : adresse', [last().method, last().url], ['POST', `${BASE}/invoices`])
  eq('création : corps (ni numéro, ni statut, ni références du devis)', last().body, { estimateId: E3, kind: 'acompte', amount: 2946900, label: 'Acompte' })
  handler = () => ({ status: 422, body: { message: 'x', errors: { amount: ['Le montant dépasse ce qu’il reste à facturer sur le devis.'] } } })
  await refused('création : dépassement du devis refusé par le serveur', () => apiInvoicesService.create({ estimateId: E3, kind: 'acompte', amount: 99999999 }), 422, 'Le montant dépasse ce qu’il reste à facturer sur le devis.')

  handler = () => ({ status: 200, body: { data: invoice } })
  await apiInvoicesService.update(I1, { label: 'Acompte', amount: 2946900, dueDate: '2026-11-30' })
  eq('modification : adresse et corps', [last().method, last().url, last().body], ['PUT', `${BASE}/invoices/${I1}`, { label: 'Acompte', amount: 2946900, dueDate: '2026-11-30' }])

  // --- émission, annulation ---
  await apiInvoicesService.emit(I1)
  eq('émission : adresse', [last().method, last().url], ['POST', `${BASE}/invoices/${I1}/emit`])
  await apiInvoicesService.cancel(I1)
  eq('annulation : adresse', [last().method, last().url], ['POST', `${BASE}/invoices/${I1}/cancel`])
  handler = () => ({ status: 403, body: { message: DENIED } })
  await refused('émission : refus de droit (403)', () => apiInvoicesService.emit(I1), 403, DENIED)

  // --- paiements ---
  handler = () => ({ status: 201, body: { data: row.payments[0] } })
  const p = await apiInvoicesService.addPayment(I1, { amount: 2946900, date: '2026-11-10', method: 'virement', reference: 'VIR-0001', status: 'confirme' })
  eq('paiement : adresse et corps', [last().method, last().url, last().body], ['POST', `${BASE}/invoices/${I1}/payments`, { amount: 2946900, date: '2026-11-10', method: 'virement', reference: 'VIR-0001', status: 'confirme' }])
  eq('paiement : réponse', [p.id, p.status], [P1, 'confirme'])
  handler = () => ({ status: 422, body: { message: 'x', errors: { amount: ['Le paiement dépasse le solde dû'] } } })
  await refused('paiement : dépassement du solde refusé par le serveur', () => apiInvoicesService.addPayment(I1, { amount: 9, date: '2026-11-10', method: 'especes', status: 'confirme' }), 422, 'Le paiement dépasse le solde dû')

  handler = () => ({ status: 200, body: { data: { ...row.payments[0], status: 'rembourse' } } })
  const refunded = await apiInvoicesService.setPaymentStatus(P1, 'rembourse')
  eq('statut de paiement : adresse et corps', [last().method, last().url, last().body], ['PATCH', `${BASE}/payments/${P1}/status`, { status: 'rembourse' }])
  eq('statut de paiement : réponse', refunded.status, 'rembourse')

  // --- déjà facturé : somme des factures du devis, hors annulées ---
  const other = { ...row, invoice: { ...invoice, id: 'x2', amount: 3000000 } }
  const cancelled = { ...row, invoice: { ...invoice, id: 'x3', amount: 500000, baseStatus: 'annulee' as const } }
  handler = () => ({ status: 200, body: { data: [row, other, cancelled] } })
  eq('déjà facturé : 2 946 900 + 3 000 000 (l’annulée ne compte pas)', await apiInvoicesService.invoicedFor(E3), 5946900)

  console.log(fails === 0 ? '\nTOUT EST OK' : `\n${fails} ÉCHEC(S)`)
  process.exit(fails === 0 ? 0 : 1)
}
main()