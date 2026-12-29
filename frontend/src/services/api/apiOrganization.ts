/**
 * Profil de l'entreprise via l'API Laravel. Mêmes signatures que le service simulé.
 *
 * Le serveur est la référence : tout compte connecté lit le profil (il figure en en-tête des devis et des factures),
 * seul l'administrateur l'enregistre. Le contenu envoyé REMPLACE le profil : un champ facultatif omis est effacé, et
 * le profil cesse d'être « de démonstration » (isDemo) dès le premier enregistrement.
 */
import type { Organization, OrganizationService } from '../../types/organization'
import { api } from './httpClient'

export const apiOrganizationService: OrganizationService = {
  async get() {
    const res = await api.get<{ data: Organization }>('/organization')
    return res.data
  },

  async update(input) {
    const res = await api.put<{ data: Organization }>('/organization', {
      name: input.name,
      address: input.address,
      phone: input.phone,
      email: input.email,
      nif: input.nif,
      stat: input.stat,
      footerNote: input.footerNote,
      paymentInstructions: input.paymentInstructions,
      logo: input.logo,
    })
    return res.data
  },
}