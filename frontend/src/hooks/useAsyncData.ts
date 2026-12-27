import { useEffect, useState } from 'react'

interface AsyncState<T> {
  data?: T
  error?: string
  loading: boolean
}

/**
 * Charge des données asynchrones. Conserve les données précédentes pendant un rechargement
 * (pas de clignotement) et ignore les réponses devenues obsolètes.
 */
export function useAsyncData<T>(loader: () => Promise<T>, deps: readonly unknown[]) {
  const [state, setState] = useState<AsyncState<T>>({ loading: true })
  const [tick, setTick] = useState(0)

  useEffect(() => {
    let cancelled = false
    setState((s) => ({ data: s.data, loading: true }))
    loader()
      .then((data) => {
        if (!cancelled) setState({ data, loading: false })
      })
      .catch((e: unknown) => {
        if (!cancelled) setState({ loading: false, error: e instanceof Error ? e.message : 'Erreur inconnue' })
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick])

  return { ...state, reload: () => setTick((t) => t + 1) }
}