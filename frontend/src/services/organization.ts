/**
 * Service Organisation : simulé en mémoire, ou branché sur l'API Laravel (/api/v1/organization) quand VITE_API_URL
 * est renseignée. Même contrat dans les deux cas. Le profil de démonstration est fictif.
 */
import type { Organization, OrganizationInput, OrganizationService } from '../types/organization'
import { apiOrganizationService } from './api/apiOrganization'
import { isApiMode } from './api/httpClient'
import { auditService } from './audit'
import { assertCan } from './session'

const delay = (ms = 250) => new Promise<void>((resolve) => window.setTimeout(resolve, ms))

let organization: Organization = {
  name: 'Entreprise démo BTP',
  address: 'Lot 000, Antananarivo',
  phone: '+261 20 00 000 00',
  email: 'contact@exemple.mg',
  isDemo: true,
}

const mockOrganizationService: OrganizationService = {
  async get(): Promise<Organization> {
    await delay(150)
    return organization
  },

  async update(input: OrganizationInput): Promise<Organization> {
    assertCan('administrer', 'settings')
    await delay()
    const logo = input.logo === undefined ? organization.logo : (input.logo ?? undefined)
    organization = { ...input, logo, isDemo: false }
    auditService.record('parametres.entreprise', 'Profil de l’entreprise modifié')
    return organization
  },
}

/** Serveur Laravel si VITE_API_URL est renseignée, sinon service simulé en mémoire. */
export const organizationService: OrganizationService = isApiMode ? apiOrganizationService : mockOrganizationService