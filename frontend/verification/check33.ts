// Export Excel d'un devis : mêmes montants que le document, archive lisible, texte jamais interprété.
import { estimateSheets } from '../src/lib/estimateExport'
import { buildXlsx } from '../src/lib/xlsx'
import type { Estimate, EstimateVersion } from '../src/types/estimate'

let failed = 0
function check(label: string, ok: boolean) {
  if (ok) console.log(`OK   ${label}`)
  else {
    failed++
    console.error(`ÉCHEC ${label}`)
  }
}

const version: EstimateVersion = {
  id: 'v1',
  number: 1,
  status: 'accepte',
  params: { overheadPct: 10, discountPct: 5, taxPct: 0 },
  createdAt: '2026-12-28',
  createdBy: 'essai',
  sections: [
    {
      id: 's1',
      name: 'Gros œuvre',
      lines: [
        { id: 'a', code: 'MU-01', designation: '=1+1 <mur> & "brique"', unit: 'm2', quantity: 35.87, unitPrice: 20300, category: 'materiaux', source: 'manual' },
        { id: 'b', designation: 'Maçon', unit: 'j', quantity: 5, unitPrice: 30000, category: 'main_oeuvre', source: 'labor' },
      ],
    },
  ],
}
const estimate: Estimate = { id: 'e', projectId: 'p', number: 'D-2026-001', title: 'Essai', versions: [version], isDemo: false, createdAt: '2026-12-28' }

const sheets = estimateSheets({ estimate, version, organization: { name: 'Entreprise', address: 'Antananarivo', isDemo: false } })
const value = (sheet: number, label: string) => sheets[sheet].rows.find((r) => r[0] === label)?.at(-1)

check('sept feuilles', sheets.length === 7)
check('total des lots', value(0, 'Total des lots') === 878161)
check('total à payer', value(0, 'Total à payer (Ar)') === Math.round(965977 - 48299))
check('total matériaux', value(3, 'Total') === 728161)
check('total main-d’œuvre', value(4, 'Total') === 150000)

const bytes = buildXlsx(sheets)
const text = new TextDecoder().decode(bytes)
check('signature ZIP', bytes[0] === 0x50 && bytes[1] === 0x4b)
check('texte échappé', text.includes('=1+1 &lt;mur&gt; &amp; &quot;brique&quot;'))
check('aucune formule', !text.includes('<f>'))

if (process.env.XLSX_OUT) (await import('node:fs')).writeFileSync(process.env.XLSX_OUT, bytes)
if (failed > 0) process.exit(1)