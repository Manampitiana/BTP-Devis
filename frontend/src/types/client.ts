export type ClientType = 'particulier' | 'entreprise'

export interface Client {
  id: string
  type: ClientType
  /** Nom complet (particulier) ou raison sociale (entreprise). */
  name: string
  contactName?: string
  phone?: string
  email?: string
  billingAddress: string
  /** Adresse du chantier, si différente de l'adresse de facturation. */
  siteAddress?: string
  /** Informations légales : facultatives, à collecter seulement si nécessaires. */
  nif?: string
  stat?: string
  /** Archivé plutôt que supprimé : les documents liés restent consultables. */
  archived: boolean
  /** Donnée de démonstration, jamais à utiliser comme donnée réelle. */
  isDemo: boolean
  createdAt: string
}

export type ClientInput = Omit<Client, 'id' | 'archived' | 'isDemo' | 'createdAt'>

export interface ClientQuery {
  search?: string
  type?: ClientType
  includeArchived?: boolean
}

/** Contrat commun au service simulé et au service qui parle à l'API Laravel. */
export interface ClientsService {
  list(query?: ClientQuery): Promise<Client[]>
  get(id: string): Promise<Client | null>
  listAllForAdmin(): Promise<Client[]>
  create(input: ClientInput): Promise<Client>
  update(id: string, input: ClientInput): Promise<Client>
  setArchived(id: string, archived: boolean): Promise<Client>
}