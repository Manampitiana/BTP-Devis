;(globalThis as any).window = globalThis
import { dashboardAlerts, dashboardKpis, estimatesByStatus, invoiceReport, priceSeries, projectsByStatus, varianceReport, formatCompactAr } from '../src/lib/reports'
import { clientsService } from '../src/services/clients'
import { estimatesService } from '../src/services/estimates'
import { expensesService } from '../src/services/expenses'
import { invoicesService } from '../src/services/invoices'
import { materialsService } from '../src/services/catalog'
import { projectsService } from '../src/services/projects'

let fails = 0
const eq = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) fails++
  console.log(ok ? 'OK  ' : 'FAIL', label, ok ? '' : `\n     obtenu ${JSON.stringify(got)}\n     attendu ${JSON.stringify(want)}`)
}
async function main() {
  const data = {
    estimates: await estimatesService.list(),
    projects: await projectsService.list({ includeArchived: true }),
    clients: await clientsService.list({ includeArchived: true }),
    invoices: await invoicesService.list(),
    materials: await materialsService.list({ includeInactive: true }),
    expenses: await expensesService.listAll(),
  }
  const today = '2026-11-21'
  const st = Object.fromEntries(estimatesByStatus(data).map((r) => [r.status, r]))
  eq('devis brouillon (v2 de D-001 + D-002)', [st.brouillon.count, st.brouillon.total], [2, 10412600])
  eq('devis accepté (D-003)', [st.accepte.count, st.accepte.total], [1, 9823000])
  const k = dashboardKpis(data, today)
  eq('KPI devis en cours', k.openEstimates, { count: 2, total: 10412600 })
  eq('KPI devis acceptés', k.acceptedEstimates, { count: 1, total: 9823000 })
  eq('KPI projets en cours', k.activeProjects, 1)
  eq('KPI encaissé / reste', [k.collected, k.outstanding], [3946900, 2000000])
  eq('KPI échues', [k.overdueCount, k.overdueAmount], [1, 2000000])
  const al = dashboardAlerts(data, today)
  eq('alertes (ids)', al.map((a) => a.id), ['factures-echues', 'budgets', 'prix'])
  eq('alerte budgets -> suivi du projet', al.find((a) => a.id === 'budgets')!.to, '/projets/d3a20000-0000-4000-8000-000000000003/suivi')
  eq('alerte prix : 3 matériaux', al.find((a) => a.id === 'prix')!.message, '3 matériaux ont un prix ancien ou manquant.')
  const inv = invoiceReport(data, {}, today)
  eq('facturation', [inv.billed, inv.collected, inv.outstanding, inv.overdueCount], [5946900, 3946900, 2000000, 1])
  eq('facturation par client', inv.byClient.map((c) => [c.name, c.outstanding]), [['Famille Rasoamanana', 2000000]])
  const v = varianceReport(data)
  eq('écart : 1 projet avec budget', v.map((r) => [r.project.id, r.row.budget, r.row.engaged, r.row.spent, r.row.remaining, r.row.usedPct, r.row.state]), [['d3a20000-0000-4000-8000-000000000003', 8930000, 1900000, 5300000, 1730000, 80.6, 'ok']])
  eq('séries prix ciment', priceSeries(data.materials.find((m) => m.material.id === 'd3a60000-0000-4000-8000-000000000001')!).map((p) => p.price), [30000, 31000, 31500, 32000])
  // filtres
  const c1 = Object.fromEntries(estimatesByStatus(data, { clientId: 'd3a10000-0000-4000-8000-000000000001' }).map((r) => [r.status, r.count]))
  eq('filtre client Rakoto : 1 devis brouillon, 0 accepté', [c1.brouillon, c1.accepte], [1, 0])
  const d = Object.fromEntries(estimatesByStatus(data, { from: '2026-11-01' }).map((r) => [r.status, [r.count, r.total]]))
  eq('filtre période >= 01/11 : seulement D-002 (brouillon, 0 Ar)', [d.brouillon, d.accepte], [[1, 0], [0, 0]])
  eq('filtre projet sans budget → 0 ligne', varianceReport(data, { projectId: 'd3a20000-0000-4000-8000-000000000001' }).length, 0)
  eq('projets par statut en_cours', projectsByStatus(data).find((r) => r.status === 'en_cours')!.count, 1)
  eq('format compact', [formatCompactAr(9823000), formatCompactAr(45000), formatCompactAr(350)], ['9,8 M', '45 k', '350'])
  console.log(fails === 0 ? '\nTOUT EST OK' : `\n${fails} ÉCHEC(S)`)
  process.exit(fails ? 1 : 0)
}
main()