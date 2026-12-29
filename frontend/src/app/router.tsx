import { createBrowserRouter } from 'react-router-dom'
import { AppShell, type RouteHandle } from '../components/layout'
import AuditPage from '../pages/AuditPage'
import CatalogPage from '../pages/CatalogPage'
import ClientDetailPage from '../pages/ClientDetailPage'
import ChangePasswordPage from '../pages/ChangePasswordPage'
import ClientsPage from '../pages/ClientsPage'
import DashboardPage from '../pages/DashboardPage'
import EstimateEditorPage from '../pages/EstimateEditorPage'
import EstimatePreviewPage from '../pages/EstimatePreviewPage'
import EstimatesPage from '../pages/EstimatesPage'
import InvoiceDetailPage from '../pages/InvoiceDetailPage'
import InvoicePreviewPage from '../pages/InvoicePreviewPage'
import InvoicesPage from '../pages/InvoicesPage'
import LaborPage from '../pages/LaborPage'
import ForgotPasswordPage from '../pages/ForgotPasswordPage'
import LoginPage from '../pages/LoginPage'
import ResetPasswordPage from '../pages/ResetPasswordPage'
import MaterialDetailPage from '../pages/MaterialDetailPage'
import MetrePage from '../pages/MetrePage'
import NotFoundPage from '../pages/NotFoundPage'
import PlanPage from '../pages/PlanPage'
import ProjectDetailPage from '../pages/ProjectDetailPage'
import ProjectsPage from '../pages/ProjectsPage'
import ReportsPage from '../pages/ReportsPage'
import SettingsPage from '../pages/SettingsPage'
import SupplierComparisonPage from '../pages/SupplierComparisonPage'
import SupplierDetailPage from '../pages/SupplierDetailPage'
import SuppliersPage from '../pages/SuppliersPage'
import TrackingPage from '../pages/TrackingPage'
import UiKitPage from '../pages/UiKitPage'
import UsersPage from '../pages/UsersPage'
import WorkDetailPage from '../pages/WorkDetailPage'
import WorksPage from '../pages/WorksPage'
import { Guarded, HomeRoute, RequireAuth, RequirePermission } from './guards'

const crumb = (label: string): RouteHandle => ({ crumb: label })

/**
 * Chaque module est protégé par le droit de consulter sa ressource. Les pages qui touchent une autre
 * ressource (métré, suivi des dépenses, paramètres) ont leur propre garde.
 */
export const router = createBrowserRouter([
  { path: '/connexion', element: <LoginPage /> },
  { path: '/mot-de-passe-oublie', element: <ForgotPasswordPage /> },
  { path: '/reinitialiser', element: <ResetPasswordPage /> },
  {
    element: <RequireAuth />,
    children: [
      { path: '/mot-de-passe', element: <ChangePasswordPage /> },
      {
        path: '/',
        element: <AppShell />,
        handle: crumb('Accueil'),
        children: [
          {
            index: true,
            element: (
              <HomeRoute>
                <DashboardPage />
              </HomeRoute>
            ),
          },
          {
            path: 'projets',
            element: <RequirePermission resource="projects" />,
            handle: crumb('Projets'),
            children: [
              { index: true, element: <ProjectsPage /> },
              {
                path: ':projectId',
                handle: crumb('Fiche projet'),
                children: [
                  { index: true, element: <ProjectDetailPage /> },
                  {
                    path: 'niveaux/:levelId/plan',
                    handle: crumb('Plan du niveau'),
                    element: (
                      <Guarded resource="metre">
                        <PlanPage />
                      </Guarded>
                    ),
                  },
                  {
                    path: 'metre',
                    handle: crumb('Métré'),
                    element: (
                      <Guarded resource="metre">
                        <MetrePage />
                      </Guarded>
                    ),
                  },
                  {
                    path: 'suivi',
                    handle: crumb('Suivi réel'),
                    element: (
                      <Guarded resource="expenses">
                        <TrackingPage />
                      </Guarded>
                    ),
                  },
                ],
              },
            ],
          },
          {
            path: 'devis',
            element: <RequirePermission resource="estimates" />,
            handle: crumb('Devis'),
            children: [
              { index: true, element: <EstimatesPage /> },
              {
                path: ':estimateId',
                handle: crumb('Fiche devis'),
                children: [
                  { index: true, element: <EstimateEditorPage /> },
                  {
                    path: 'apercu',
                    handle: crumb('Aperçu'),
                    element: (
                      <Guarded resource="estimates" action="exporter">
                        <EstimatePreviewPage />
                      </Guarded>
                    ),
                  },
                ],
              },
            ],
          },
          {
            path: 'factures',
            element: <RequirePermission resource="invoices" />,
            handle: crumb('Factures'),
            children: [
              { index: true, element: <InvoicesPage /> },
              {
                path: ':invoiceId',
                handle: crumb('Fiche facture'),
                children: [
                  { index: true, element: <InvoiceDetailPage /> },
                  {
                    path: 'apercu',
                    handle: crumb('Aperçu'),
                    element: (
                      <Guarded resource="invoices" action="exporter">
                        <InvoicePreviewPage />
                      </Guarded>
                    ),
                  },
                  {
                    path: 'recu/:paymentId',
                    handle: crumb('Reçu'),
                    element: (
                      <Guarded resource="payments" action="consulter">
                        <InvoicePreviewPage />
                      </Guarded>
                    ),
                  },
                ],
              },
            ],
          },
          {
            path: 'clients',
            element: <RequirePermission resource="clients" />,
            handle: crumb('Clients'),
            children: [
              { index: true, element: <ClientsPage /> },
              { path: ':clientId', handle: crumb('Fiche client'), element: <ClientDetailPage /> },
            ],
          },
          {
            path: 'catalogue',
            element: <RequirePermission resource="catalog" />,
            handle: crumb('Catalogue'),
            children: [
              { index: true, element: <CatalogPage /> },
              { path: 'main-oeuvre', handle: crumb('Main-d’œuvre'), element: <LaborPage /> },
              {
                path: 'fournisseurs',
                handle: crumb('Fournisseurs'),
                children: [
                  { index: true, element: <SuppliersPage /> },
                  { path: 'comparatif', handle: crumb('Comparatif'), element: <SupplierComparisonPage /> },
                  { path: ':supplierId', handle: crumb('Fiche fournisseur'), element: <SupplierDetailPage /> },
                ],
              },
              {
                path: 'ouvrages',
                handle: crumb('Ouvrages'),
                children: [
                  { index: true, element: <WorksPage /> },
                  { path: ':workId', handle: crumb('Fiche ouvrage'), element: <WorkDetailPage /> },
                ],
              },
              { path: ':materialId', handle: crumb('Fiche matériau'), element: <MaterialDetailPage /> },
            ],
          },
          {
            path: 'rapports',
            handle: crumb('Rapports'),
            element: (
              <Guarded resource="reports">
                <ReportsPage />
              </Guarded>
            ),
          },
          {
            path: 'parametres',
            element: <RequirePermission resource="settings" action="administrer" />,
            handle: crumb('Paramètres'),
            children: [
              { index: true, element: <SettingsPage /> },
              {
                path: 'utilisateurs',
                handle: crumb('Utilisateurs'),
                element: (
                  <Guarded resource="users" action="administrer">
                    <UsersPage />
                  </Guarded>
                ),
              },
              {
                path: 'journal',
                handle: crumb('Journal'),
                element: (
                  <Guarded resource="audit">
                    <AuditPage />
                  </Guarded>
                ),
              },
            ],
          },
          {
            path: 'composants',
            handle: crumb('Composants'),
            element: (
              <Guarded resource="settings" action="administrer">
                <UiKitPage />
              </Guarded>
            ),
          },
        ],
      },
    ],
  },
  { path: '*', element: <NotFoundPage /> },
])