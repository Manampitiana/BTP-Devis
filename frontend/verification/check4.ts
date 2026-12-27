;(globalThis as any).window = globalThis
import { compareMaterials, pricesBySupplier } from '../src/lib/suppliers'
import { materialsService } from '../src/services/catalog'
import { suppliersService } from '../src/services/suppliers'
import { currentPrice } from '../src/lib/pricing'

let fails = 0
const eq = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) fails++
  console.log(ok ? 'OK  ' : 'FAIL', label, ok ? '' : `\n     obtenu ${JSON.stringify(got)}\n     attendu ${JSON.stringify(want)}`)
}
async function main() {
  const mats = await materialsService.list({ includeInactive: true })
  const sup = await suppliersService.list()
  const today = '2026-11-21'
  const rows = compareMaterials(mats, sup, today)
  const by = Object.fromEntries(rows.map((r) => [r.row.material.id, r]))
  const cell = (m: string, s: string) => by[m].cells.find((c) => c.supplierId === s)!

  eq('matériaux comparés (avec au moins un prix fournisseur)', rows.map((r) => r.row.material.id).sort(), ['d3a60000-0000-4000-8000-000000000001', 'd3a60000-0000-4000-8000-000000000002', 'd3a60000-0000-4000-8000-000000000003', 'd3a60000-0000-4000-8000-000000000004', 'd3a60000-0000-4000-8000-000000000005', 'd3a60000-0000-4000-8000-000000000006', 'd3a60000-0000-4000-8000-000000000007'])
  // Ciment : A 32 000 (02/11), B 31 500 (30/10) → B meilleur, A = +1,6 %
  eq('ciment : meilleur = B', [cell('d3a60000-0000-4000-8000-000000000001', 'd3a50000-0000-4000-8000-000000000002').isBest, cell('d3a60000-0000-4000-8000-000000000001', 'd3a50000-0000-4000-8000-000000000001').isBest], [true, false])
  eq('ciment : écart A', cell('d3a60000-0000-4000-8000-000000000001', 'd3a50000-0000-4000-8000-000000000001').gapPct, 1.6)
  // Sable : Carrière 45 000, B 47 000 → Carrière meilleur, B = +4,4 %
  eq('sable : meilleur = Carrière', cell('d3a60000-0000-4000-8000-000000000002', 'd3a50000-0000-4000-8000-000000000003').isBest, true)
  eq('sable : écart B', cell('d3a60000-0000-4000-8000-000000000002', 'd3a50000-0000-4000-8000-000000000002').gapPct, 4.4)
  // Carrelage : A 43 500, Revêtements 45 000 → A meilleur, Revêtements = +3,4 %
  eq('carrelage : meilleur = A', cell('d3a60000-0000-4000-8000-000000000007', 'd3a50000-0000-4000-8000-000000000001').isBest, true)
  eq('carrelage : écart Revêtements', cell('d3a60000-0000-4000-8000-000000000007', 'd3a50000-0000-4000-8000-000000000005').gapPct, 3.4)
  // Fer : B 18 500, A 18 900 → B meilleur, A = +2,2 %
  eq('fer : meilleur = B', cell('d3a60000-0000-4000-8000-000000000005', 'd3a50000-0000-4000-8000-000000000002').isBest, true)
  eq('fer : écart A', cell('d3a60000-0000-4000-8000-000000000005', 'd3a50000-0000-4000-8000-000000000001').gapPct, 2.2)
  eq('gravillon : un seul fournisseur', [by['d3a60000-0000-4000-8000-000000000003'].pricedCount, by['d3a60000-0000-4000-8000-000000000003'].cells.find((c) => c.entry)!.state], [1, 'ancien'])
  // À une date antérieure, seuls les prix déjà en vigueur comptent
  const early = compareMaterials(mats, sup, '2026-10-20')
  const ciment = early.find((r) => r.row.material.id === 'd3a60000-0000-4000-8000-000000000001')!
  eq('au 20/10 : ciment A = 31 000 (12/09), B = 31 500 (30/10) pas encore en vigueur', [ciment.cells.find((c) => c.supplierId === 'd3a50000-0000-4000-8000-000000000001')!.entry!.price, ciment.cells.find((c) => c.supplierId === 'd3a50000-0000-4000-8000-000000000002')!.entry], [31000, undefined])
  // Filtre de zone : fournisseurs d'Antsirabe uniquement
  const antsirabe = compareMaterials(mats, sup.filter((s) => s.region === 'Antsirabe'), today)
  eq('zone Antsirabe : sable et gravillon seulement', antsirabe.map((r) => r.row.material.id).sort(), ['d3a60000-0000-4000-8000-000000000002', 'd3a60000-0000-4000-8000-000000000003', 'd3a60000-0000-4000-8000-000000000004'])
  // Le prix actuel global du catalogue n'a pas changé
  const cur = (id: string) => currentPrice(mats.find((m) => m.material.id === id)!.prices, today)!.price
  eq('prix actuels inchangés (ciment, sable, fer, carrelage)', [cur('d3a60000-0000-4000-8000-000000000001'), cur('d3a60000-0000-4000-8000-000000000002'), cur('d3a60000-0000-4000-8000-000000000005'), cur('d3a60000-0000-4000-8000-000000000007')], [32000, 45000, 18500, 45000])
  eq('pricesBySupplier ciment', [...pricesBySupplier(mats.find((m) => m.material.id === 'd3a60000-0000-4000-8000-000000000001')!.prices, today).keys()].sort(), ['d3a50000-0000-4000-8000-000000000001', 'd3a50000-0000-4000-8000-000000000002'])
  console.log(fails === 0 ? '\nTOUT EST OK' : `\n${fails} ÉCHEC(S)`)
  process.exit(fails ? 1 : 0)
}
main()