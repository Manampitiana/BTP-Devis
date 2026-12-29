// Montants en toutes lettres (devis, factures, reçus).
import { amountInWords } from '../src/lib/amountInWords'

const cases: [number, string][] = [
  [0, 'zéro ariary'],
  [21, 'vingt et un ariary'],
  [71, 'soixante et onze ariary'],
  [80, 'quatre-vingts ariary'],
  [91, 'quatre-vingt-onze ariary'],
  [200, 'deux cents ariary'],
  [201, 'deux cent un ariary'],
  [1000, 'mille ariary'],
  [80000, 'quatre-vingt mille ariary'],
  [200000, 'deux cent mille ariary'],
  [500000, 'cinq cent mille ariary'],
  [1000000, 'un million d’ariary'],
  [200000000, 'deux cents millions d’ariary'],
  [1690717, 'un million six cent quatre-vingt-dix mille sept cent dix-sept ariary'],
  [2000000080, 'deux milliards quatre-vingts ariary'],
]

let failed = 0
for (const [n, expected] of cases) {
  const got = amountInWords(n)
  if (got === expected) console.log(`OK   ${expected}`)
  else {
    failed++
    console.error(`ÉCHEC ${n} : « ${got} » au lieu de « ${expected} »`)
  }
}
console.log(`${cases.length - failed}/${cases.length} montants corrects`)
if (failed > 0) process.exit(1)