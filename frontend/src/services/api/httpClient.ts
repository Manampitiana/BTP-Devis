/**
 * Client HTTP de l'API Laravel (/api/v1) : jeton Bearer, erreurs normalisées, délai maximal.
 *
 * Les services qui parlent au serveur ne savent rien de fetch : ils appellent `api.get(...)`, etc.
 * Tous les messages d'erreur renvoyés ici sont en français et sans détail technique : les écrans
 * affichent `error.message` tel quel.
 */

type Env = { VITE_API_URL?: string }
// `import.meta.env` n'existe que sous Vite ; les scripts de vérification (Node) n'en ont pas.
const env = (import.meta as unknown as { env?: Env }).env

/** Adresse de base de l'API, sans barre finale. Ex. : http://127.0.0.1:8000/api/v1 */
export const API_URL = (env?.VITE_API_URL ?? '').trim().replace(/\/+$/, '')

/** Vrai quand VITE_API_URL est renseignée : les services branchés parlent au serveur, sinon ils restent simulés. */
export const isApiMode = API_URL !== ''

const TOKEN_KEY = 'btp.token'
const TIMEOUT_MS = 20_000

/**
 * Jeton d'accès conservé le temps de l'onglet (sessionStorage), comme la session de démonstration.
 * Limite connue : un script malveillant injecté dans la page (XSS) pourrait le lire ; d'où l'importance
 * de ne jamais afficher de contenu non échappé.
 */
export const tokenStore = {
  get(): string | null {
    try {
      return window.sessionStorage.getItem(TOKEN_KEY)
    } catch {
      return null
    }
  },
  set(token: string): void {
    try {
      window.sessionStorage.setItem(TOKEN_KEY, token)
    } catch {
      /* stockage indisponible : la session ne survivra pas à un rechargement */
    }
  },
  clear(): void {
    try {
      window.sessionStorage.removeItem(TOKEN_KEY)
    } catch {
      /* ignoré */
    }
  },
}

export class ApiError extends Error {
  constructor(
    message: string,
    /** Code HTTP ; 0 quand le serveur n'a pas pu être joint. */
    readonly status: number,
    /** Code stable envoyé par le serveur, ex. « password_change_required ». */
    readonly code?: string,
    /** Erreurs par champ (réponse 422), clés en camelCase comme les champs envoyés. */
    readonly fieldErrors: Record<string, string[]> = {},
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

interface ApiConfig {
  baseUrl: string
  fetchImpl: typeof fetch
}

let config: ApiConfig = { baseUrl: API_URL, fetchImpl: (...args) => fetch(...args) }

/** Pour les scripts de vérification : remplace l'adresse et la fonction fetch. */
export function configureApi(partial: Partial<ApiConfig>): void {
  config = { ...config, ...partial }
}

let onUnauthorized: (() => void) | null = null

/** Appelé quand le serveur refuse le jeton (session expirée ou compte suspendu) : l'interface se déconnecte. */
export function setUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorized = handler
}

type QueryValue = string | number | boolean | undefined

interface RequestOptions {
  body?: unknown
  query?: Record<string, QueryValue>
  /** Faux pour la connexion : pas de jeton, et un 401 n'est pas une session expirée. */
  auth?: boolean
}

function buildQuery(query?: Record<string, QueryValue>): string {
  if (!query) return ''
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== '') params.set(key, String(value))
  }
  const text = params.toString()
  return text ? `?${text}` : ''
}

function isFieldErrors(value: unknown): value is Record<string, string[]> {
  return (
    typeof value === 'object' &&
    value !== null &&
    Object.values(value).every((v) => Array.isArray(v) && v.every((m) => typeof m === 'string'))
  )
}

/** Messages par défaut de Laravel, en anglais et techniques : remplacés par du français. */
function toApiError(status: number, json: unknown): ApiError {
  const body = (typeof json === 'object' && json !== null ? json : {}) as { message?: unknown; code?: unknown; errors?: unknown }
  const server = typeof body.message === 'string' ? body.message : ''
  const code = typeof body.code === 'string' ? body.code : undefined
  const fieldErrors = isFieldErrors(body.errors) ? body.errors : {}

  let message: string
  if (status === 422) {
    message = Object.values(fieldErrors).flat()[0] ?? 'Les informations saisies sont invalides.'
  } else if (status === 401) {
    message = server && server !== 'Unauthenticated.' ? server : 'Votre session a expiré. Reconnectez-vous.'
  } else if (status === 403) {
    message = server && server !== 'This action is unauthorized.' ? server : 'Accès refusé : votre profil n’a pas le droit d’effectuer cette action.'
  } else if (status === 404) {
    message = 'Élément introuvable.'
  } else if (status === 405) {
    message = 'Cette action n’est pas disponible.'
  } else if (status === 413) {
    message = 'Le fichier est trop lourd pour le serveur.'
  } else if (status === 429) {
    message = server && server !== 'Too Many Attempts.' ? server : 'Trop de requêtes. Réessayez dans un instant.'
  } else if (status >= 500) {
    message = 'Erreur du serveur. Réessayez plus tard.'
  } else {
    message = server || 'La requête a échoué.'
  }
  return new ApiError(message, status, code, fieldErrors)
}

const UPLOAD_TIMEOUT_MS = 180_000

/** Télécharge un fichier protégé : le jeton est dans l'en-tête, un simple lien ne suffirait pas. */
export async function downloadFile(path: string): Promise<Blob> {
  const token = tokenStore.get()
  let response: Response
  try {
    response = await config.fetchImpl(`${config.baseUrl}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
  } catch {
    throw new ApiError('Impossible de joindre le serveur. Vérifiez votre connexion et réessayez.', 0)
  }
  if (response.status === 401 && token) {
    tokenStore.clear()
    onUnauthorized?.()
  }
  if (!response.ok) throw toApiError(response.status, null)
  return response.blob()
}

async function request<T>(method: string, path: string, options: RequestOptions = {}): Promise<T> {
  const { body, query, auth = true } = options
  const token = auth ? tokenStore.get() : null

  const headers: Record<string, string> = { Accept: 'application/json' }
  // Envoi de fichier : le navigateur pose lui-même le Content-Type (avec la frontière « multipart »).
  const form = typeof FormData !== 'undefined' && body instanceof FormData ? body : null
  if (body !== undefined && !form) headers['Content-Type'] = 'application/json'
  if (token) headers.Authorization = `Bearer ${token}`

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), form ? UPLOAD_TIMEOUT_MS : TIMEOUT_MS)
  let response: Response
  try {
    response = await config.fetchImpl(`${config.baseUrl}${path}${buildQuery(query)}`, {
      method,
      headers,
      body: form ?? (body === undefined ? undefined : JSON.stringify(body)),
      signal: controller.signal,
    })
  } catch {
    throw new ApiError('Impossible de joindre le serveur. Vérifiez votre connexion et réessayez.', 0)
  } finally {
    clearTimeout(timer)
  }

  const text = await response.text()
  let json: unknown = null
  if (text) {
    try {
      json = JSON.parse(text)
    } catch {
      json = null
    }
  }

  if (response.ok) return json as T

  // 401 avec un jeton envoyé : la session n'est plus valide, on la ferme côté interface.
  if (response.status === 401 && token) {
    tokenStore.clear()
    onUnauthorized?.()
  }
  throw toApiError(response.status, json)
}

export const api = {
  get: <T>(path: string, query?: Record<string, QueryValue>) => request<T>('GET', path, { query }),
  post: <T>(path: string, body?: unknown, options: Pick<RequestOptions, 'auth'> = {}) => request<T>('POST', path, { body: body ?? {}, ...options }),
  put: <T>(path: string, body: unknown) => request<T>('PUT', path, { body }),
  patch: <T>(path: string, body: unknown) => request<T>('PATCH', path, { body }),
  delete: <T = void>(path: string) => request<T>('DELETE', path),
}