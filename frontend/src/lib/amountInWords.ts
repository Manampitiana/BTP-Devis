/** Montant entier en Ariary écrit en toutes lettres (français), pour les documents. */
const UNITS = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize', 'dix-sept', 'dix-huit', 'dix-neuf']
const TENS = ['', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante']

function under100(n: number): string {
  if (n < 20) return UNITS[n]
  if (n < 70) {
    const t = TENS[Math.floor(n / 10)]
    const u = n % 10
    if (u === 0) return t
    return u === 1 ? `${t} et un` : `${t}-${UNITS[u]}`
  }
  if (n < 80) return n === 71 ? 'soixante et onze' : `soixante-${UNITS[n - 60]}`
  return n === 80 ? 'quatre-vingts' : `quatre-vingt-${UNITS[n - 80]}`
}

/** 1 à 999. `final` : faux devant « mille », où « cent » et « vingt » ne prennent pas de s. */
function under1000(n: number, final: boolean): string {
  const h = Math.floor(n / 100)
  const rest = n % 100
  const parts: string[] = []
  if (h > 0) parts.push(h === 1 ? 'cent' : `${UNITS[h]} cent${rest === 0 && final ? 's' : ''}`)
  if (rest > 0) parts.push(rest === 80 && !final ? 'quatre-vingt' : under100(rest))
  return parts.join(' ')
}

export function numberInWords(n: number): string {
  if (!Number.isSafeInteger(n) || n < 0 || n >= 1e15) throw new RangeError('Montant non pris en charge')
  if (n === 0) return UNITS[0]
  const parts: string[] = []
  for (const [value, word] of [[1e12, 'billion'], [1e9, 'milliard'], [1e6, 'million']] as const) {
    const count = Math.floor(n / value) % 1000
    if (count > 0) parts.push(`${under1000(count, true)} ${word}${count > 1 ? 's' : ''}`)
  }
  const thousands = Math.floor(n / 1000) % 1000
  if (thousands > 0) parts.push(thousands === 1 ? 'mille' : `${under1000(thousands, false)} mille`)
  if (n % 1000 > 0) parts.push(under1000(n % 1000, true))
  return parts.join(' ')
}

export function amountInWords(n: number): string {
  // « un million d’ariary », mais « un million cent ariary ».
  return `${numberInWords(n)}${n >= 1e6 && n % 1e6 === 0 ? ' d’' : ' '}ariary`
}