// DQE et BPU : totaux identiques au devis, un seul prix par ouvrage dans le BPU.
import { bpuSheets, dqeSheets } from '../src/lib/estimateExport'
import type { Estimate, EstimateLine, EstimateVersion } from '../src/types/estimate'

let failed = 0
function check(label: string, ok: boolean) {
  if (ok) console.log(`OK   ${label}`)
  else {
    failed++
    console.error(`ÉCHEC ${label}`)
  }
}

const wall = (id: string, room: string): EstimateLine => ({ id, designation: `Mur (RDC, ${room})`, unit: 'm2', quantity: 10, unitPrice: 20000, category: 'materiaux', source: 'metre' })
const version: EstimateVersion = {
  id: 'v', number: 1, status: 'brouillon', createdAt: '2026-12-29', createdBy: 'essai',
  params: { overheadPct: 10, discountPct: 0, taxPct: 0 },
  sections: [{ id: 's', name: 'Gros œuvre', lines: [wall('a', 'Séjour'), wall('b', 'Chambre')] }],
}
const estimate: Estimate = { id: 'e', projectId: 'p', number: 'D-1', title: 'Essai', versions: [version], isDemo: false, createdAt: '2026-12-29' }
const args = { estimate, version, organization: { name: 'Entreprise', address: 'Antananarivo', isDemo: false } }

const dqe = dqeSheets(args)[0].rows
const value = (label: string) => dqe.find((r) => r[1] === label)?.at(-1)
check('lignes numérotées', dqe.some((r) => r[0] === '1.2'))
check('total des lots', value('Total des lots') === 400000)
check('total général', value('Total général (Ar)') === 440000)
check('pas de ligne de remise à 0 %', !dqe.some((r) => String(r[1]).startsWith('Remise')))

const bpu = bpuSheets(args)[0].rows.slice(6)
check('un seul prix pour le même ouvrage', bpu.length === 1 && bpu[0][1] === 'Mur')
check('prix en lettres', bpu[0]?.[4] === 'vingt mille ariary')
if (failed > 0) process.exit(1)