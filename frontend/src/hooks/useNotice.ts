import { useEffect, useState } from 'react'

/** Message de confirmation qui disparaît seul. */
export function useNotice(durationMs = 4000) {
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!message) return
    const t = window.setTimeout(() => setMessage(null), durationMs)
    return () => window.clearTimeout(t)
  }, [message, durationMs])

  return { message, show: setMessage }
}