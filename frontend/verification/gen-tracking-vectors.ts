// Produit les cas de test que le SERVEUR rejoue (backend/tests/Unit/TrackingVectorsTest.php) : les valeurs attendues
// viennent du code TypeScript du frontend (tracking.ts, estimates.ts, money.ts). Si les calculs divergent, le test PHP échoue.
//
//   npx tsx verification/gen-tracking-vectors.ts     # écrit ../backend/tests/Fixtures/tracking_vectors.json
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { compareByCategory, compareByLot, computeMargins, percent, projectVariance } from '../src/lib/tracking'
import { sectionTotal, versionTotals } from '../src/lib/estimates'
import type { EstimateVersion } from '../src/types/estimate'
import type { Expense } from '../src/types/expense'

function mulberry32(seed: number) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const rnd = mulberry32(20261209)
const int = (min: number, max: number) => min + Math.floor(rnd() * (max - min + 1))
const pick = <T,>(xs: readonly T[]): T => xs[int(0, xs.length - 1)]
const CATEGORIES = ['materiaux', 'main_oeuvre', 'transport', 'materiel', 'sous_traitance'] as const
const LOTS = ['Gros œuvre', 'Revêtements', 'Transport']

const percents: Array<[number, number, number | null]> = []
for (const [p, w] of [[0, 100], [1, 3], [2, 3], [1, 8], [5, 8], [100, 0], [0, 0], [9823000, 9823000], [9000, 10000], [50, 1000]] as const) percents.push([p, w, percent(p, w) ?? null])
for (let i = 0; i < 120; i++) { const w = int(0, 5_000_000); const p = int(0, 6_000_000); percents.push([p, w, percent(p, w) ?? null]) }

const cases: unknown[] = []
for (let n = 0; n < 90; n++) {
  const withVersion = rnd() > 0.15
  const lots = Array.from({ length: int(1, 3) }, (_, k) => ({
    id: `s${k}`, name: LOTS[k],
    lines: Array.from({ length: int(0, 4) }, (_, l) => ({
      id: `l${k}${l}`, designation: 'x', unit: 'u', quantity: int(1, 200) / 10, unitPrice: int(0, 400_000), category: pick(CATEGORIES), source: 'manual',
    })),
  }))
  const params = { overheadPct: pick([0, 10, 7.5]), discountPct: pick([0, 5, 20]), taxPct: pick([0, 20]) }
  const version = { id: 'v', number: 1, status: 'accepte', sections: lots, params, createdAt: '2026-01-01', createdBy: 'x' } as unknown as EstimateVersion
  const expenses: Expense[] = Array.from({ length: int(0, 8) }, (_, i) => ({
    id: `e${i}`, projectId: 'p', category: pick(CATEGORIES), lot: pick([undefined, LOTS[0], LOTS[1], 'Lot inconnu', '']) || undefined, label: 'x',
    amount: int(1, 3_000_000), date: '2026-11-01', state: pick(['engage', 'depense'] as const), recordedBy: 'x', recordedAt: '2026-11-01', isDemo: false,
  }))
  const totals = withVersion ? versionTotals(version) : undefined
  cases.push({
    budget: withVersion ? {
      byCategory: totals!.byCategory, directCost: totals!.directCost, subtotalAfterDiscount: totals!.subtotalAfterDiscount,
      sections: lots.map((s) => ({ name: s.name, total: sectionTotal(s as never) })),
    } : null,
    expenses: expenses.map((e) => ({ state: e.state, amount: e.amount, category: e.category, lot: e.lot ?? null })),
    expected: {
      project: withVersion ? projectVariance(version, expenses) : null,
      byCategory: compareByCategory(withVersion ? version : undefined, expenses),
      byLot: compareByLot(withVersion ? version : undefined, expenses),
      margins: computeMargins(withVersion ? version : undefined, expenses),
    },
  })
}

const out = resolve(process.argv[2] ?? '../backend/tests/Fixtures/tracking_vectors.json')
mkdirSync(dirname(out), { recursive: true })
// undefined (usedPct, pourcentages absents) devient null dans le JSON : le serveur renvoie null.
writeFileSync(out, JSON.stringify({ generatedBy: 'frontend/verification/gen-tracking-vectors.ts', percents, cases }, (_k, v) => (v === undefined ? null : v), 1))
console.log(`OK  ${percents.length} pourcentages, ${cases.length} suivis -> ${out}`)