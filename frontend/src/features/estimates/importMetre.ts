import { sectionsFromMetre, type MetreImport } from '../../lib/estimates'
import { materialsService } from '../../services/catalog'
import { metreService } from '../../services/metre'
import { structureService } from '../../services/structure'
import { worksService } from '../../services/works'

/** Charge ce qu'il faut pour transformer le métré validé d'un projet en lignes de devis. */
export async function loadMetreSections(projectId: string, existing: ReadonlySet<string>): Promise<MetreImport> {
  const [metreLines, items, categories, materials, structure] = await Promise.all([
    metreService.list(projectId),
    worksService.listItems({ includeInactive: true }),
    worksService.listCategories(),
    materialsService.list({ includeInactive: true }),
    structureService.load(projectId),
  ])

  const levelName = new Map(structure.levels.map((l) => [l.id, l.name]))
  const locations = new Map(structure.rooms.map((r) => [r.id, `${levelName.get(r.levelId) ?? ''}, ${r.name}`]))

  return sectionsFromMetre({
    metreLines,
    items: new Map(items.map((i) => [i.id, i])),
    categories,
    materials: new Map(materials.map((r) => [r.material.id, r])),
    locations,
    existing,
  })
}