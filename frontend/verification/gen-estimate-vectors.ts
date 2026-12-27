// Produit les cas de test que le SERVEUR rejoue (backend/tests/Feature/EstimateVectorsTest.php) : les valeurs attendues
// viennent du code TypeScript du frontend (money.ts, estimates.ts, recipes.ts, pricing.ts). Si les deux
// calculs divergent un jour, le test PHP échoue.
//
//   npx tsx verification/gen-estimate-vectors.ts            # écrit ../backend/tests/Fixtures/estimate_vectors.json
//
// Les cas restent dans la plage où les nombres JavaScript sont exacts (produits < 9 × 10^15) : au-delà, c'est le
// serveur (arithmétique entière) qui est exact et JavaScript qui s'arrondit.
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { computeTotals, lineAmount, percentOf } from '../src/lib/money'
import { checkBeforeSubmit } from '../src/lib/estimates'
import { computeRecipeCost } from '../src/lib/recipes'
import type { EstimateVersion } from '../src/types/estimate'

// Générateur pseudo-aléatoire à graine fixe : le fichier produit est reproductible.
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
const rnd = mulberry32(20261207)
const int = (min: number, max: number) => min + Math.floor(rnd() * (max - min + 1))
const pick = <T,>(xs: readonly T[]): T => xs[int(0, xs.length - 1)]
const dec = (min: number, max: number, digits: number) => Number((min + rnd() * (max - min)).toFixed(digits))

const CATEGORIES = ['materiaux', 'main_oeuvre', 'transport', 'materiel', 'sous_traitance'] as const

// --- Montants de ligne -------------------------------------------------------------------------------------------
const lineAmounts: Array<[number, number, number]> = []
const addLine = (q: number, p: number) => lineAmounts.push([q, p, lineAmount(q, p)])
// Cas « demi » : le résultat tombe pile sur .5
for (const [q, p] of [[0.5, 1], [1.5, 1], [2.5, 1], [0.001, 500], [0.001, 499], [0.003, 500], [12.345, 10], [0.125, 4], [1, 0], [0.5, 3]] as const) addLine(q, p)
for (let i = 0; i < 300; i++) addLine(int(1, 20_000_000) / 1000, int(1, 5_000_000))
for (let i = 0; i < 60; i++) addLine(int(1, 100_000_000) / 1000, int(1, 40_000_000))

// --- Pourcentages --------------------------------------------------------------------------------------------------
const percents: Array<[number, number, number]> = []
const addPct = (b: number, r: number) => percents.push([b, r, percentOf(b, r)])
for (const [b, r] of [[1000, 7.5], [10, 5], [1, 50], [3, 16.67], [9_823_000, 10], [100, 0.01], [-1000, 7.5], [0, 20], [999, 100], [5, 10]] as const) addPct(b, r)
for (let i = 0; i < 200; i++) addPct(int(0, 9_000_000_000), dec(0, 100, 2))

// --- Totaux d'un devis ---------------------------------------------------------------------------------------------
const totals: Array<{ lines: Array<{ category: string; quantity: number; unitPrice: number }>; params: { overheadPct: number; discountPct: number; taxPct: number }; expected: unknown }> = []
for (let i = 0; i < 80; i++) {
  const lines = Array.from({ length: int(0, 12) }, () => ({ category: pick(CATEGORIES), quantity: int(1, 500_000) / 1000, unitPrice: int(0, 3_000_000) }))
  const params = { overheadPct: dec(0, 30, 2), discountPct: dec(0, 15, 2), taxPct: dec(0, 25, 2) }
  totals.push({ lines, params, expected: computeTotals(lines, params) })
}
// Le cas de démonstration : devis D-2026-003 (frais 10 %, sans taxe) = 9 823 000 Ar.
{
  const lines = [
    { category: 'materiaux', quantity: 1, unitPrice: 4_200_000 },
    { category: 'sous_traitance', quantity: 1, unitPrice: 1_500_000 },
    { category: 'materiaux', quantity: 85, unitPrice: 38_000 },
  ]
  const params = { overheadPct: 10, discountPct: 0, taxPct: 0 }
  totals.push({ lines, params, expected: computeTotals(lines, params) })
}

// --- Contrôles avant émission --------------------------------------------------------------------------------------
const TODAY = '2026-12-07'
const checks: Array<{ lines: unknown[]; params: unknown; validUntil: string | null; today: string; expected: string[] }> = []
for (let i = 0; i < 60; i++) {
  const lines = Array.from({ length: int(0, 5) }, (_, k) => ({
    id: `l${k}`,
    designation: pick(['Dalle', '  ', 'Carrelage 60 × 60', 'Enduit', '']),
    unit: 'm2',
    quantity: pick([0, 1, 2.5, 40]),
    unitPrice: pick([0, 1000, 45_000]),
    category: pick(CATEGORIES),
    source: 'manual',
    flag: pick([undefined, undefined, 'Recette non validée', 'Prix de matériau manquant']),
  }))
  const params = { overheadPct: pick([0, 10, 101, -1, 7.5]), discountPct: pick([0, 5, 150]), taxPct: pick([0, 20]) }
  const validUntil = pick([undefined, '2026-12-01', '2026-12-07', '2026-12-31'])
  const version = { sections: [{ id: 's', name: 'Lot', lines }], params, validUntil } as unknown as EstimateVersion
  checks.push({
    lines: lines.map((l) => ({ designation: l.designation, quantity: l.quantity, unitPrice: l.unitPrice, flag: l.flag ?? null })),
    params,
    validUntil: validUntil ?? null,
    today: TODAY,
    expected: checkBeforeSubmit(version, TODAY),
  })
}
// Aucune ligne.
checks.push({ lines: [], params: { overheadPct: 0, discountPct: 0, taxPct: 0 }, validUntil: '2027-01-31', today: TODAY, expected: checkBeforeSubmit({ sections: [], params: { overheadPct: 0, discountPct: 0, taxPct: 0 }, validUntil: '2027-01-31' } as unknown as EstimateVersion, TODAY) })

// --- Coût des matériaux d'une recette ------------------------------------------------------------------------------
const UNIT_PAIRS = [
  ['u', 'u'], ['sac', 'kg'], ['t', 'kg'], ['kg', 't'], ['m3', 'L'], ['L', 'm3'], ['m2', 'm2'], ['sac', 'sac'], ['m', 'u'], ['t', 'm3'],
] as const
const ASOF = '2026-12-07'
const recipes: Array<{ components: unknown[]; materials: Record<string, unknown>; asOf: string; expected: unknown }> = []
for (let i = 0; i < 80; i++) {
  const materials: Record<string, { purchaseUnit: string; useUnit: string; conversions: unknown[]; prices: Array<{ effectiveDate: string; price: number }> }> = {}
  const rows = new Map<string, { material: any; prices: any[] }>()
  const count = int(1, 4)
  for (let m = 0; m < count; m++) {
    const [purchaseUnit, useUnit] = pick(UNIT_PAIRS)
    const conversions = rnd() < 0.6 && purchaseUnit !== useUnit ? [{ from: purchaseUnit, to: useUnit, factor: pick([50, 25, 0.5, 1.2, 0, -3]) }] : []
    const prices = Array.from({ length: int(0, 3) }, () => ({ effectiveDate: pick(['2026-09-01', '2026-11-15', '2026-12-07', '2026-12-07', '2027-01-10']), price: int(100, 900_000) }))
    // Rangées de la plus ancienne saisie à la plus récente, comme l'API : par date d'effet (le tri est stable).
    prices.sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate))
    const id = `m${m}`
    materials[id] = { purchaseUnit, useUnit, conversions, prices }
    rows.set(id, { material: { id, purchaseUnit, useUnit, conversions }, prices: prices.map((p, k) => ({ id: `${id}-p${k}`, materialId: id, ...p })) })
  }
  const components = Array.from({ length: int(1, 4) }, (_, k) => {
    const materialId = rnd() < 0.08 ? 'absent' : `m${int(0, count - 1)}`
    return { id: `c${k}`, materialId, quantityPerUnit: dec(0, 50, 3), lossPct: pick([0, 5, 7.5, 12.25, 30, 120]) }
  })
  const cost = computeRecipeCost(components as any, rows as any, ASOF)
  recipes.push({
    components: components.map((c) => ({ materialId: c.materialId, quantityPerUnit: c.quantityPerUnit, lossPct: c.lossPct })),
    materials,
    asOf: ASOF,
    expected: { total: cost.total, complete: cost.complete, lines: cost.lines.map((l) => ({ amount: l.amount ?? null, issue: l.issue ?? null })) },
  })
}

const out = resolve(process.argv[2] ?? '../backend/tests/Fixtures/estimate_vectors.json')
mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, JSON.stringify({ generatedBy: 'frontend/verification/gen-estimate-vectors.ts', lineAmounts, percents, totals, checks, recipes }, null, 1))
console.log(`OK  ${lineAmounts.length} montants de ligne, ${percents.length} pourcentages, ${totals.length} totaux, ${checks.length} contrôles, ${recipes.length} recettes -> ${out}`)