/**
 * Message d'erreur à montrer à l'utilisateur. Avec le serveur, l'erreur porte déjà un message en français
 * (règle métier refusée, droit manquant, serveur injoignable) : on l'affiche tel quel. Sans message utilisable,
 * on retombe sur le texte de repli donné par l'écran.
 */
export function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message.trim() !== '' ? error.message : fallback
}