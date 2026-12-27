export interface Supplier {
  id: string
  name: string
  contactName?: string
  phone?: string
  email?: string
  address?: string
  /** Région ou ville : sert de « zone » pour comparer les prix (cahier des charges, 5.10). */
  region?: string
  /** Conditions de livraison : délai, minimum de commande, transport. */
  deliveryTerms?: string
  /** Produits et services fournis, en texte libre. Les prix, eux, sont dans le catalogue. */
  products?: string
  active: boolean
  isDemo: boolean
  createdAt: string
}

export type SupplierInput = Omit<Supplier, 'id' | 'active' | 'isDemo' | 'createdAt'>

/** Contrat commun au service simulé et au service qui parle à l'API Laravel. */
export interface SuppliersService {
  list(query?: { includeInactive?: boolean }): Promise<Supplier[]>
  get(id: string): Promise<Supplier | null>
  create(input: SupplierInput): Promise<Supplier>
  update(id: string, input: SupplierInput): Promise<Supplier>
  setActive(id: string, active: boolean): Promise<void>
}