/**
 * Journal d'audit simulé (cahier des charges, 5.1 et 11). Il enregistre les actions sensibles
 * sans jamais y mettre de mot de passe ni de secret.
 */
import { canUser } from '../lib/permissions'
import type { AuditEvent, AuditService } from '../types/auth'
import { apiAuditList } from './api/apiAudit'
import { isApiMode } from './api/httpClient'
import { session } from './session'

const delay = (ms = 200) => new Promise<void>((resolve) => window.setTimeout(resolve, ms))

let events: AuditEvent[] = [
  { id: 'demo-a1', at: '2026-11-18T08:12:00.000Z', userName: 'Njaka Rabe', action: 'devis.statut', label: 'Devis D-2026-003, version 1, passé au statut « accepte »', target: 'D-2026-003' },
  { id: 'demo-a2', at: '2026-11-12T09:40:00.000Z', userName: 'Fanja Ramanana', action: 'facture.emise', label: 'Facture F-2026-002 émise', target: 'F-2026-002' },
  { id: 'demo-a3', at: '2026-11-06T07:05:00.000Z', userName: 'Fanja Ramanana', action: 'facture.emise', label: 'Facture F-2026-001 émise', target: 'F-2026-001' },
]

const mockAuditService: AuditService = {
  /** Enregistre une action au nom de l'utilisateur connecté. */
  record(action: string, label: string, target?: string, who?: { id?: string; name: string }): void {
    const user = session.get()
    const actor = who ?? (user ? { id: user.id, name: user.name } : { name: 'Système' })
    events = [{ id: crypto.randomUUID(), at: new Date().toISOString(), userId: actor.id, userName: actor.name, action, label, target }, ...events].slice(0, 500)
  },

  async list(): Promise<AuditEvent[]> {
    await delay()
    if (!canUser(session.get(), 'consulter', 'audit')) throw new Error('Accès refusé : le journal est réservé aux administrateurs.')
    return [...events]
  },
}

/**
 * Avec le serveur, la LECTURE vient de l'API (qui journalise elle-même ses actions). `record` reste local :
 * il ne sert qu'aux modules encore simulés (devis, factures, paramètres), dont les événements n'apparaissent
 * pas dans le journal du serveur tant qu'ils ne sont pas branchés.
 */
export const auditService: AuditService = isApiMode ? { record: mockAuditService.record, list: apiAuditList } : mockAuditService