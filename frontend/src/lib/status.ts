/**
 * Statuts recommandés (cahier des charges, annexe B) : libellé et ton visuel.
 * Logique pure : l'interface décide seulement comment afficher le ton.
 */
export type StatusTone = 'neutre' | 'ok' | 'verif' | 'erreur' | 'actif'
export type StatusDomain = 'projet' | 'devis' | 'facture' | 'paiement' | 'mesure' | 'materiau'

export interface StatusInfo {
  label: string
  tone: StatusTone
}

export const STATUSES: Record<StatusDomain, Record<string, StatusInfo>> = {
  projet: {
    brouillon: { label: 'Brouillon', tone: 'neutre' },
    etude: { label: 'Étude', tone: 'neutre' },
    valide: { label: 'Validé', tone: 'ok' },
    en_cours: { label: 'En cours', tone: 'actif' },
    suspendu: { label: 'Suspendu', tone: 'verif' },
    termine: { label: 'Terminé', tone: 'ok' },
    archive: { label: 'Archivé', tone: 'neutre' },
  },
  devis: {
    brouillon: { label: 'Brouillon', tone: 'neutre' },
    en_validation: { label: 'En validation', tone: 'verif' },
    envoye: { label: 'Envoyé', tone: 'actif' },
    accepte: { label: 'Accepté', tone: 'ok' },
    refuse: { label: 'Refusé', tone: 'erreur' },
    expire: { label: 'Expiré', tone: 'erreur' },
    annule: { label: 'Annulé', tone: 'neutre' },
  },
  facture: {
    brouillon: { label: 'Brouillon', tone: 'neutre' },
    emise: { label: 'Émise', tone: 'actif' },
    partiellement_payee: { label: 'Partiellement payée', tone: 'verif' },
    payee: { label: 'Payée', tone: 'ok' },
    echue: { label: 'Échue', tone: 'erreur' },
    annulee: { label: 'Annulée', tone: 'neutre' },
  },
  paiement: {
    en_attente: { label: 'En attente', tone: 'verif' },
    confirme: { label: 'Confirmé', tone: 'ok' },
    rejete: { label: 'Rejeté', tone: 'erreur' },
    rembourse: { label: 'Remboursé', tone: 'neutre' },
  },
  materiau: {
    actif: { label: 'Actif', tone: 'ok' },
    inactif: { label: 'Inactif', tone: 'neutre' },
    archive: { label: 'Archivé', tone: 'neutre' },
  },
  mesure: {
    brouillon: { label: 'Brouillon', tone: 'neutre' },
    calculee: { label: 'Calculée', tone: 'neutre' },
    a_verifier: { label: 'À vérifier', tone: 'verif' },
    validee: { label: 'Validée', tone: 'ok' },
    rejetee: { label: 'Rejetée', tone: 'erreur' },
  },
}

export function getStatus(domain: StatusDomain, status: string): StatusInfo {
  return STATUSES[domain][status] ?? { label: status, tone: 'neutre' }
}