import { useAuth } from '../contexts/AuthContext'
import type { ReportData } from '../lib/reports'
import { clientsService } from '../services/clients'
import { estimatesService } from '../services/estimates'
import { expensesService } from '../services/expenses'
import { invoicesService } from '../services/invoices'
import { materialsService } from '../services/catalog'
import { projectsService } from '../services/projects'
import { useAsyncData } from './useAsyncData'

/**
 * Charge d'un coup tout ce dont le tableau de bord et les rapports ont besoin. Les factures et les dépenses ne sont
 * demandées que si le profil peut les consulter : le serveur refuserait le reste (403) et ferait échouer toute la page.
 */
export function useReportData() {
  const { can } = useAuth()
  const invoicesAccess = can('consulter', 'invoices')
  const expensesAccess = can('consulter', 'expenses')

  return useAsyncData<ReportData>(async () => {
    const [estimates, projects, clients, invoices, materials, expenses] = await Promise.all([
      estimatesService.list(),
      projectsService.list({ includeArchived: true }),
      clientsService.list({ includeArchived: true }),
      invoicesAccess ? invoicesService.list() : Promise.resolve([]),
      materialsService.list({ includeInactive: true }),
      expensesAccess ? expensesService.listAll() : Promise.resolve([]),
    ])
    return { estimates, projects, clients, invoices, materials, expenses, access: { invoices: invoicesAccess, expenses: expensesAccess } }
  }, [invoicesAccess, expensesAccess])
}