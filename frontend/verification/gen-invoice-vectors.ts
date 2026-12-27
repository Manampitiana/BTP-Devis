// Produit les cas de test que le SERVEUR rejoue (backend/tests/Unit/InvoiceVectorsTest.php) : les valeurs attendues
// viennent du code TypeScript du frontend (invoices.ts, money.ts). Si les deux calculs divergent, le test PHP échoue.
//
//   npx tsx verification/gen-invoice-vectors.ts     # écrit ../backend/tests/Fixtures/invoice_vectors.json
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { canAcceptPayment } from '../src/lib/money'
import { checkBeforeEmit, confirmedPaid, committedPaid, findDuplicatePayment, invoiceStatus, PAYMENT_TRANSITIONS, validateInvoiceAmount } from '../src/lib/invoices'
import type { Payment } from '../src/types/invoice'

function mulberry32(seed: number) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const rnd = mulberry32(20261208)
const int = (min: number, max: number) => min + Math.floor(rnd() * (max - min + 1))
const pick = <T,>(xs: readonly T[]): T => xs[int(0, xs.length - 1)]

const TODAY = '2026-12-08'
const METHODS = ['especes', 'virement', 'cheque', 'mobile_money'] as const
const STATUSES = ['en_attente', 'confirme', 'rejete', 'rembourse'] as const
const DATES = ['2026-11-10', '2026-11-15', '2026-12-08', '2026-12-20']

const payment = (i: number): Payment => ({
  id: `p${i}`, invoiceId: 'i', amount: pick([1000, 2500, 1000, 400000, 2946900]), date: pick(DATES), method: pick(METHODS),
  reference: pick([undefined, 'VIR-1', ' vir-1 ', 'MM-9', '']), status: pick(STATUSES), recordedBy: 'x', recordedAt: '2026-11-10',
})
const wire = (p: Payment) => ({ status: p.status, amount: p.amount, date: p.date, method: p.method, reference: p.reference ?? null })

const statuses: unknown[] = []
const duplicates: unknown[] = []
const paid: unknown[] = []
for (let n = 0; n < 150; n++) {
  const payments = Array.from({ length: int(0, 4) }, (_, i) => payment(i))
  const baseStatus = pick(['brouillon', 'emise', 'emise', 'emise', 'annulee'] as const)
  const amount = pick([1000, 2946900, 5000, 3000000])
  const dueDate = pick([undefined, '2026-11-30', '2026-12-08', '2026-12-31'])
  statuses.push({ baseStatus, amount, dueDate: dueDate ?? null, payments: payments.map(wire), today: TODAY, expected: invoiceStatus({ baseStatus, amount, dueDate }, payments, TODAY) })
  paid.push({ payments: payments.map(wire), confirmed: confirmedPaid(payments), committed: committedPaid(payments) })

  const candidate = { amount: pick([1000, 2500, 400000]), date: pick(DATES), method: pick(METHODS), reference: pick([undefined, 'VIR-1', 'vir-1', 'MM-9', '']) }
  duplicates.push({ payments: payments.map(wire), candidate: { ...candidate, reference: candidate.reference ?? null }, expected: findDuplicatePayment(payments, candidate) !== undefined })
}

const amounts: unknown[] = []
for (const [amount, remaining] of [[0, 100], [-5, 100], [100, 100], [101, 100], [1, 0], [50, 100], [9823000, 9823000]] as const) {
  const r = validateInvoiceAmount(amount, remaining)
  amounts.push({ amount, remaining, expected: r.ok ? null : r.error })
}
const paymentChecks: unknown[] = []
for (const [total, already, amount] of [[1000, 0, 1000], [1000, 0, 1001], [1000, 600, 400], [1000, 600, 401], [1000, 0, 0], [1000, 0, -1], [0, 0, 1]] as const) {
  const r = canAcceptPayment(total, already, amount)
  paymentChecks.push({ total, already, amount, expected: r.ok ? null : r.error })
}
const emits: unknown[] = []
for (let n = 0; n < 60; n++) {
  const inv = {
    amount: pick([0, -1, 1000]), label: pick(['', ' a ', 'Acompte', '  ']),
    issueDate: pick([undefined, '2026-12-08', '2026-12-01']), dueDate: pick([undefined, '2026-12-05', '2026-12-31']),
  }
  emits.push({ ...inv, issueDate: inv.issueDate ?? null, dueDate: inv.dueDate ?? null, expected: checkBeforeEmit(inv) })
}

const transitions = Object.fromEntries(Object.entries(PAYMENT_TRANSITIONS).map(([k, v]) => [k, [...v]]))
const out = resolve(process.argv[2] ?? '../backend/tests/Fixtures/invoice_vectors.json')
mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, JSON.stringify({ generatedBy: 'frontend/verification/gen-invoice-vectors.ts', statuses, paid, duplicates, amounts, paymentChecks, emits, transitions }, null, 1))
console.log(`OK  ${statuses.length} statuts, ${duplicates.length} doublons, ${amounts.length} montants, ${paymentChecks.length} paiements, ${emits.length} émissions -> ${out}`)