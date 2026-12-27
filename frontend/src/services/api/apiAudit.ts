/** Journal d'audit via l'API Laravel : lecture seule, réservée au profil qui a le droit « consulter audit ». */
import type { AuditEvent } from '../../types/auth'
import { api } from './httpClient'

export const apiAuditList = async (): Promise<AuditEvent[]> => {
  const res = await api.get<{ data: AuditEvent[] }>('/audit-events', { limit: 500 })
  return res.data
}