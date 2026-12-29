// Montants en toutes lettres (devis, factures, reçus).
import { amountInWords } from '../src/lib/amountInWords'

const cases: [number, string][] = [
  [0, 'zéro Ariary'],
  [21, 'vingt et un Ariary'],
  [71, 'soixante et onze Ariary'],
  [80, 'quatre-vingts Ariary'],
  [91, 'quatre-vingt-onze Ariary'],
  [200, 'deux cents Ariary'],
  [201, 'deux cent un Ariary'],
  [1000, 'mille Ariary'],
  [80000, 'quatre-vingt mille Ariary'],
  [200000, 'deux cent mille Ariary'],
  [500000, 'cinq cent mille Ariary'],
  [1000000, 'un million d’Ariary'],
  [200000000, 'deux cents millions d’Ariary'],
  [1690717, 'un million six cent quatre-vingt-dix mille sept cent dix-sept Ariary'],
  [2000000080, 'deux milliards quatre-vingts Ariary'],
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