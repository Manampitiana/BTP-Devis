/** Profil de l'entreprise, affiché en en-tête et en pied des documents. */
export interface Organization {
  name: string
  address: string
  phone?: string
  email?: string
  /** Informations légales : facultatives, à renseigner seulement si nécessaires aux documents. */
  nif?: string
  stat?: string
  footerNote?: string
  /** Où et comment payer (Mobile money, virement…) : imprimé sur les factures. */
  paymentInstructions?: string
  /** Logo PNG ou JPEG en « data URI », 200 Ko au plus. */
  logo?: string
  /** Vrai tant que le profil n'a pas été renseigné par l'entreprise. */
  isDemo: boolean
}

/** logo : absent, le logo en place est conservé ; null, il est retiré. */
export type OrganizationInput = Omit<Organization, 'isDemo' | 'logo'> & { logo?: string | null }


/** Contrat commun au service simulé et au service qui parle à l'API Laravel. */
export interface OrganizationService {
  /** Lisible par tout compte connecté : l'en-tête figure sur les documents que chacun consulte. */
  get(): Promise<Organization>
  /** Remplace le profil (administrateur seulement) : un champ facultatif omis est effacé. */
  update(input: OrganizationInput): Promise<Organization>
}