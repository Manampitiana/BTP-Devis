/** Différences entre deux versions d'un devis. */
import type { EstimateLine, EstimateVersion } from '../types/estimate'
import { versionTotals } from './estimates'
import { lineAmount } from './money'

export interface LineChange {
  kind: 'ajoutee' | 'retiree' | 'modifiee'
  lot: string
  designation: string
  before?: EstimateLine
  after?: EstimateLine
  /** Variation du montant de la ligne. */
  delta: number
}

/** Une ligne est reconnue par son lot, son code, sa désignation et son unité (les doublons sont pris dans l'ordre). */
function indexLines(version: EstimateVersion) {
  const map = new Map<string, { lot: string; line: EstimateLine }>()
  const counts = new Map<string, number>()
  for (const section of version.sections) {
    for (const line of section.lines) {
      const base = JSON.stringify([section.name, line.code ?? '', line.designation, line.unit])
      const n = counts.get(base) ?? 0
      counts.set(base, n + 1)
      map.set(`${base}#${n}`, { lot: section.name, line })
    }
  }
  return map
}

const amount = (l: EstimateLine) => lineAmount(l.quantity, l.unitPrice)

export function compareVersions(before: EstimateVersion, after: EstimateVersion) {
  const olds = indexLines(before)
  const news = indexLines(after)
  const changes: LineChange[] = []

  for (const [key, { lot, line }] of news) {
    const old = olds.get(key)?.line
    if (!old) changes.push({ kind: 'ajoutee', lot, designation: line.designation, after: line, delta: amount(line) })
    else if (old.quantity !== line.quantity || old.unitPrice !== line.unitPrice || old.category !== line.category) {
      changes.push({ kind: 'modifiee', lot, designation: line.designation, before: old, after: line, delta: amount(line) - amount(old) })
    }
  }
  for (const [key, { lot, line }] of olds) {
    if (!news.has(key)) changes.push({ kind: 'retiree', lot, designation: line.designation, before: line, delta: -amount(line) })
  }

  const a = versionTotals(before)
  const b = versionTotals(after)
  const rates = (
    [
      ['Frais généraux', 'overheadPct'],
      ['Remise', 'discountPct'],
      ['Taxe', 'taxPct'],
    ] as const
  )
    .filter(([, k]) => before.params[k] !== after.params[k])
    .map(([label, k]) => ({ label, before: before.params[k], after: after.params[k] }))

  return { changes, rates, totalBefore: a.total, totalAfter: b.total, totalDelta: b.total - a.total }
}