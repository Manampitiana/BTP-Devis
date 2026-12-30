// Comparaison de versions : lignes ajoutées, retirées, modifiées, taux et total.
import { compareVersions } from '../src/lib/compareVersions'
import type { EstimateLine, EstimateVersion } from '../src/types/estimate'

let failed = 0
function check(label: string, ok: boolean) {
  if (ok) console.log(`OK   ${label}`)
  else {
    failed++
    console.error(`ÉCHEC ${label}`)
  }
}

const line = (id: string, designation: string, quantity: number, unitPrice: number): EstimateLine => ({ id, designation, unit: 'u', quantity, unitPrice, category: 'materiaux', source: 'manual' })
const version = (number: number, lines: EstimateLine[], discountPct = 0): EstimateVersion => ({
  id: `v${number}`, number, status: 'brouillon', createdAt: '2026-12-29', createdBy: 'essai',
  params: { overheadPct: 0, discountPct, taxPct: 0 },
  sections: [{ id: `s${number}`, name: 'Lot', lines }],
})

const v1 = version(1, [line('a', 'Brique', 100, 300), line('b', 'Porte', 1, 50000), line('c', 'Vis', 2, 100)])
// Les identifiants changent d'une version à l'autre : la comparaison ne doit pas s'y fier.
const v2 = version(2, [line('x', 'Brique', 120, 300), line('y', 'Vis', 2, 100), line('z', 'Fenêtre', 1, 40000)], 10)
const result = compareVersions(v1, v2)
const kinds = result.changes.map((c) => `${c.kind}:${c.designation}`).sort().join(' ')

check('trois changements', kinds === 'ajoutee:Fenêtre modifiee:Brique retiree:Porte')
check('variation de la ligne modifiée', result.changes.find((c) => c.designation === 'Brique')?.delta === 6000)
check('remise signalée', result.rates.length === 1 && result.rates[0].after === 10)
check('totaux', result.totalBefore === 80200 && result.totalAfter === 68580)
check('versions identiques', compareVersions(v1, v1).changes.length === 0)
if (failed > 0) process.exit(1)