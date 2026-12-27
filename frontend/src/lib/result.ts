/**
 * Résultat explicite plutôt que des exceptions : le calcul métier ne « plante » pas,
 * il renvoie une raison lisible que l'interface peut afficher.
 */
export type Ok<T> = { ok: true; value: T }
export type Err = { ok: false; error: string }
export type Result<T> = Ok<T> | Err

export const ok = <T>(value: T): Ok<T> => ({ ok: true, value })
export const err = (error: string): Err => ({ ok: false, error })