/**
 * Service Clients : simulé en mémoire (délai réseau), ou branché sur l'API Laravel (/api/v1/clients)
 * quand VITE_API_URL est renseignée. Les signatures sont identiques : les écrans ne changent pas.
 * Les identifiants de démonstration sont les mêmes que ceux du seeder Laravel (DemoClientsSeeder).
 */
import type { Client, ClientInput, ClientQuery, ClientsService } from '../types/client'
import { apiClientsService } from './api/apiClients'
import { isApiMode } from './api/httpClient'
import { assertCan, session } from './session'

const delay = (ms = 250) => new Promise<void>((resolve) => window.setTimeout(resolve, ms))

const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

let clients: Client[] = [
  {
    id: 'd3a10000-0000-4000-8000-000000000001',
    type: 'particulier',
    name: 'Rakoto Andriamihaja',
    phone: '+261 34 00 123 45',
    email: 'rakoto@exemple.mg',
    billingAddress: 'Lot II M 45, Ivandry, Antananarivo',
    siteAddress: 'Lot 112, Ambohijatovo, Antsirabe',
    archived: false,
    isDemo: true,
    createdAt: '2026-09-14',
  },
  {
    id: 'd3a10000-0000-4000-8000-000000000002',
    type: 'entreprise',
    name: 'Société Mahafaly Immobilier',
    contactName: 'Hery Randrianasolo',
    phone: '+261 32 00 456 78',
    email: 'contact@mahafaly.exemple.mg',
    billingAddress: 'Immeuble Zital, Ankorondrano, Antananarivo',
    nif: '1000000000',
    stat: '00000000000000',
    archived: false,
    isDemo: true,
    createdAt: '2026-08-02',
  },
  {
    id: 'd3a10000-0000-4000-8000-000000000003',
    type: 'particulier',
    name: 'Famille Rasoamanana',
    phone: '+261 33 00 789 01',
    billingAddress: 'Tanambao V, Toamasina',
    archived: false,
    isDemo: true,
    createdAt: '2026-10-21',
  },
  {
    id: 'd3a10000-0000-4000-8000-000000000004',
    type: 'entreprise',
    name: 'Association Fanilo',
    contactName: 'Soa Rabemananjara',
    email: 'fanilo@exemple.mg',
    billingAddress: 'Analakely, Antananarivo',
    archived: true,
    isDemo: true,
    createdAt: '2026-05-10',
  },
]

/** Un compte « client » ne voit que sa propre fiche : le serveur filtrera de la même façon. */
const ownOnly = (c: Client): boolean => {
  const u = session.get()
  return u?.role !== 'client' || c.id === u.clientId
}

const mockClientsService: ClientsService = {
  async list(query: ClientQuery = {}): Promise<Client[]> {
    await delay()
    const needle = query.search ? normalize(query.search.trim()) : ''
    return clients
      .filter(ownOnly)
      .filter((c) => query.includeArchived || !c.archived)
      .filter((c) => !query.type || c.type === query.type)
      .filter(
        (c) =>
          !needle ||
          [c.name, c.contactName, c.email, c.phone].some((v) => v && normalize(v).includes(needle)),
      )
      .sort((a, b) => a.name.localeCompare(b.name, 'fr'))
  },

  async get(id: string): Promise<Client | null> {
    await delay(150)
    const found = clients.find((c) => c.id === id)
    return found && ownOnly(found) ? found : null
  },

  /** Tous les clients, pour rattacher un compte « client » à un client. Réservé aux administrateurs. */
  async listAllForAdmin(): Promise<Client[]> {
    await delay(150)
    assertCan('administrer', 'users')
    return [...clients].sort((a, b) => a.name.localeCompare(b.name, 'fr'))
  },

  async create(input: ClientInput): Promise<Client> {
    await delay()
    const client: Client = {
      ...input,
      id: crypto.randomUUID(),
      archived: false,
      isDemo: false,
      createdAt: new Date().toISOString().slice(0, 10),
    }
    clients = [...clients, client]
    return client
  },

  async update(id: string, input: ClientInput): Promise<Client> {
    await delay()
    const current = clients.find((c) => c.id === id)
    if (!current) throw new Error('Client introuvable')
    const updated: Client = { ...current, ...input }
    clients = clients.map((c) => (c.id === id ? updated : c))
    return updated
  },

  /** Archive ou restaure : aucune suppression définitive tant que des documents peuvent y être liés. */
  async setArchived(id: string, archived: boolean): Promise<Client> {
    await delay()
    const current = clients.find((c) => c.id === id)
    if (!current) throw new Error('Client introuvable')
    const updated = { ...current, archived }
    clients = clients.map((c) => (c.id === id ? updated : c))
    return updated
  },
}

/** Serveur Laravel si VITE_API_URL est renseignée, sinon service simulé en mémoire. */
export const clientsService: ClientsService = isApiMode ? apiClientsService : mockClientsService