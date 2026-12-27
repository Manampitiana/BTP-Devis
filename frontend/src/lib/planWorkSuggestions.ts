/**
 * Aide au choix de l'ouvrage pour chaque quantité du plan : propose l'ouvrage de même unité dont le nom correspond, et prévient
 * quand le choix ne ressemble pas à la quantité (volume de maçonnerie rattaché à « Mortier », par exemple).
 * Ce ne sont que des suggestions : l'utilisateur garde la décision, et rien n'est envoyé sans son accord.
 */
import type { QuantityLine } from './planQuantities'
import type { WorkItem } from '../types/works'

interface Expect {
  /** Le nom de l'ouvrage doit correspondre à l'un de ces motifs pour être suggéré. */
  include: RegExp[]
  /** Les noms qui correspondent ici ne sont jamais suggérés. */
  exclude?: RegExp[]
  what: string
}

const norm = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

const RULES: Array<{ match: (key: string) => boolean; expect: Expect }> = [
  { match: (k) => k.startsWith('sol_'), expect: { include: [/carrelage|dallage|revetement de sol|chape|parquet/], what: 'un revêtement de sol (carrelage, dallage…)' } },
  { match: (k) => k === 'plafond', expect: { include: [/faux.?plafond|plafond/], what: 'un plafond' } },
  { match: (k) => k === 'plinthes', expect: { include: [/plinthe/], what: 'des plinthes' } },
  { match: (k) => k.startsWith('maconnerie'), expect: { include: [/maconnerie|parpaing|brique|moellon|elevation/], exclude: [/mortier|beton|enduit|peinture|carrelage/], what: 'une maçonnerie (parpaings, briques…)' } },
  { match: (k) => k.startsWith('enduit'), expect: { include: [/enduit|crepi/], what: 'un enduit' } },
  { match: (k) => k.startsWith('peinture'), expect: { include: [/peinture/], what: 'une peinture' } },
  { match: (k) => k.startsWith('menuiserie:door'), expect: { include: [/porte/], what: 'une porte' } },
  { match: (k) => k.startsWith('menuiserie:window'), expect: { include: [/fenetre|chassis|baie|menuiserie/], what: 'une fenêtre' } },
  { match: (k) => k === 'linteaux', expect: { include: [/linteau/], what: 'un linteau' } },
  { match: (k) => k === 'emprise', expect: { include: [/dalle|toiture|couverture|charpente/], what: 'une dalle ou une toiture' } },
]

/** Règle d'une ligne ; les quantités « extérieur » et « intérieur » excluent les ouvrages du côté opposé (maçonnerie, enduit). */
const ruleFor = (line: QuantityLine): Expect | undefined => {
  const e = RULES.find((r) => r.match(line.key))?.expect
  if (!e) return undefined
  const k = line.key
  const extra: RegExp[] = []
  if (/_ext(_|$)/.test(k) || k === 'enduit_exterieur') extra.push(/interieur|cloison/)
  if (/_int(_|$)/.test(k) || k === 'enduit_interieur') extra.push(/exterieur|facade/)
  return extra.length === 0 ? e : { ...e, exclude: [...(e.exclude ?? []), ...extra] }
}

/** Lignes qui ne sont jamais proposées d'office : sous-ensembles d'une autre ligne (le sol des pièces d'eau est déjà dans le sol) ou terrasse. */
const NEVER_BY_DEFAULT = new Set(['sol_pieces_eau', 'sol_terrasse'])

/**
 * Suggestions pour toutes les lignes d'un coup, SANS double comptage : un mur n'est proposé qu'une fois (en volume, sinon en surface),
 * et le sol des pièces d'eau n'est pas proposé en plus du sol.
 */
export function suggestAll(lines: readonly QuantityLine[], works: readonly WorkItem[]): Map<string, WorkItem> {
  const out = new Map<string, WorkItem>()
  for (const l of lines) {
    if (NEVER_BY_DEFAULT.has(l.key)) continue
    const w = suggestWork(l, works)
    if (w) out.set(l.key, w)
  }
  for (const side of ['ext', 'int']) if (out.has(`maconnerie_${side}_m3`)) out.delete(`maconnerie_${side}_m2`)
  return out
}

/** Ouvrage suggéré (même unité, nom correspondant), ou undefined quand rien n'est assez sûr. */
export function suggestWork(line: QuantityLine, works: readonly WorkItem[]): WorkItem | undefined {
  const expect = ruleFor(line)
  if (!expect) return undefined
  const ok = works
    .filter((w) => w.unit === line.unit)
    .filter((w) => {
      const n = norm(w.name)
      return expect.include.some((re) => re.test(n)) && !(expect.exclude ?? []).some((re) => re.test(n))
    })
  // Préférence : l'ouvrage dont la recette est validée, puis l'ordre alphabétique du code (résultat stable).
  return [...ok].sort((a, b) => Number(b.recipeStatus === 'validee') - Number(a.recipeStatus === 'validee') || a.code.localeCompare(b.code))[0]
}

/** Phrase d'alerte si l'ouvrage choisi ne ressemble pas à la quantité ; null si rien à signaler ou si l'on ne sait pas juger. */
export function workMismatch(line: QuantityLine, work: WorkItem): string | null {
  const expect = ruleFor(line)
  if (!expect) return null
  const n = norm(work.name)
  const excluded = (expect.exclude ?? []).some((re) => re.test(n))
  const matches = expect.include.some((re) => re.test(n))
  if (matches && !excluded) return null
  return `« ${work.name} » ne ressemble pas à ${expect.what} : vérifiez l’ouvrage, sinon le devis sera faussé.`
}