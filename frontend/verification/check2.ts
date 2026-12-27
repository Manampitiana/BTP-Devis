;(globalThis as any).window = globalThis
import { estimatesService } from '../src/services/estimates'
import { invoicesService } from '../src/services/invoices'
import { expensesService } from '../src/services/expenses'
import { versionTotals } from '../src/lib/estimates'
import { accountSummary, acceptedTotal, remainingToInvoice, invoiceStatus } from '../src/lib/invoices'
import { budgetSource, compareByCategory, compareByLot, computeMargins } from '../src/lib/tracking'

let fails = 0
const eq = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) fails++
  console.log(ok ? 'OK  ' : 'FAIL', label, ok ? '' : `\n     obtenu ${JSON.stringify(got)}\n     attendu ${JSON.stringify(want)}`)
}
async function main() {
  const ests = await estimatesService.list()
  const e3 = ests.find((e) => e.number === 'D-2026-003')!
  eq('D-2026-003 total (frais 10 %)', acceptedTotal(e3), 9823000)
  const rows = await invoicesService.list()
  const invs = rows.map((r) => r.invoice)
  eq('reste à facturer = 0', remainingToInvoice(9823000, invs, 'd3ad0000-0000-4000-8000-000000000003'), 0)
  eq('état de compte', accountSummary(rows), { billed: 5946900, paid: 3946900, balance: 2000000 })
  eq('F-003 solde', invs.find((i) => i.number === 'F-2026-003')!.amount, 3876100)
  eq('F-001 payée', invoiceStatus(rows.find((r) => r.invoice.number === 'F-2026-001')!.invoice, rows.find((r) => r.invoice.number === 'F-2026-001')!.payments, '2026-11-21'), 'payee')

  const src = budgetSource(ests, 'd3a20000-0000-4000-8000-000000000003')!
  eq('budget de référence', src.estimate.number, 'D-2026-003')
  eq('aucun budget pour le projet 1 (devis non accepté)', budgetSource(ests, 'd3a20000-0000-4000-8000-000000000001'), undefined)

  const ex = await expensesService.list('d3a20000-0000-4000-8000-000000000003')
  const cat = compareByCategory(src.version, ex)
  const by = Object.fromEntries(cat.map((r) => [r.key, r]))
  eq('matériaux budget/engagé/dépensé/reste', [by.materiaux.budget, by.materiaux.engaged, by.materiaux.spent, by.materiaux.remaining], [7430000, 1900000, 3900000, 1630000])
  eq('matériaux consommé %', by.materiaux.usedPct, 78.1)
  eq('matériaux état', by.materiaux.state, 'ok')
  eq('sous-traitance', [by.sous_traitance.spent, by.sous_traitance.remaining, by.sous_traitance.usedPct], [600000, 900000, 40])
  eq('main-d’œuvre hors budget', [by.main_oeuvre.budget, by.main_oeuvre.state, by.main_oeuvre.remaining], [0, 'hors_budget', -800000])
  const lot = compareByLot(src.version, ex)
  eq('lot Rénovation', [lot[0].key, lot[0].budget, lot[0].engaged, lot[0].spent, lot[0].usedPct], ['Rénovation', 8930000, 1900000, 5300000, 80.6])
  const m = computeMargins(src.version, ex)
  eq('marges', [m.revenue, m.budgetCost, m.plannedMargin, m.plannedMarginPct, m.spent, m.engaged, m.actualMargin, m.forecastMargin],
    [9823000, 8930000, 893000, 9.1, 5300000, 1900000, 4523000, 2623000])
  const none = computeMargins(undefined, ex)
  eq('sans devis accepté : revenu 0', [none.revenue, none.plannedMargin], [0, 0])
  // dépassement
  const over = compareByCategory(src.version, [...ex, ...(await Promise.all([expensesService.create({ projectId: 'd3a20000-0000-4000-8000-000000000003', category: 'sous_traitance', lot: 'Rénovation', label: 'Test dépassement', amount: 1000000, date: '2026-11-21', state: 'engage' })]))])
  eq('dépassement détecté', over.find((r) => r.key === 'sous_traitance')!.state, 'depasse')
  console.log(fails === 0 ? '\nTOUT EST OK' : `\n${fails} ÉCHEC(S)`)
  process.exit(fails ? 1 : 0)
}
main()