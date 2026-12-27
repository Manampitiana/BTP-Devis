import { useMemo } from 'react'
import { Download } from 'lucide-react'
import { Button } from '../../components/ui'
import { DEFAULT_PALETTE, layoutRooms, planToSvg, type PlanPalette } from '../../lib/floorplan'
import type { Level, Room } from '../../types/structure'

/** Couleurs de l'interface lues une fois : le SVG exporté n'a pas accès aux variables CSS de la page. */
function readPalette(): PlanPalette {
  if (typeof document === 'undefined') return DEFAULT_PALETTE
  const css = getComputedStyle(document.documentElement)
  const pick = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback
  return {
    background: pick('--c-blanc', DEFAULT_PALETTE.background),
    wall: pick('--c-encre', DEFAULT_PALETTE.wall),
    room: pick('--c-chantier-pale', DEFAULT_PALETTE.room),
    text: pick('--c-encre', DEFAULT_PALETTE.text),
    muted: pick('--c-doux', DEFAULT_PALETTE.muted),
  }
}

const fileName = (name: string): string => `plan-${name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'niveau'}.svg`

/**
 * Plan schématique d'un niveau, produit automatiquement à partir de ses pièces. Les pièces sont rangées par l'application
 * (leur position réelle n'est pas connue) et les ouvertures sont comptées, pas dessinées : voir lib/floorplan.ts.
 */
export function LevelPlan({ level, rooms }: { level: Level; rooms: Room[] }) {
  const layout = useMemo(
    () => layoutRooms(rooms.map((r) => ({ id: r.id, name: r.name, length: r.length, width: r.width, openings: r.openings }))),
    [rooms],
  )
  const title = `Plan schématique du niveau ${level.name}`
  const svg = useMemo(() => planToSvg(layout, title, readPalette()), [layout, title])

  function download() {
    const blob = new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n${svg}`], { type: 'image/svg+xml' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = fileName(level.name)
    link.click()
    URL.revokeObjectURL(url)
  }

  if (layout.rooms.length === 0) {
    return (
      <p className="p-4 text-sm text-doux">
        {layout.skipped.length > 0
          ? 'Aucune pièce n’a de dimensions valides : renseignez la longueur et la largeur pour voir le plan.'
          : 'Ajoutez des pièces à ce niveau pour voir son plan.'}
      </p>
    )
  }

  return (
    <div className="p-4">
      <p className="text-sm text-doux">
        Schéma automatique : les pièces sont rangées par l’application à leurs dimensions réelles et à l’échelle. Leur position dans le bâtiment et
        l’emplacement des portes et fenêtres ne sont pas enregistrés, donc <strong className="font-semibold text-encre">pas un plan d’architecte</strong>, ni un plan d’exécution.
      </p>
      {layout.skipped.length > 0 && (
        <p role="status" className="mt-2 border border-ocre bg-ocre-pale p-2 text-sm">
          Non dessinées, dimensions manquantes ou invalides : {layout.skipped.join(', ')}.
        </p>
      )}
      {/* Le texte SVG est produit par lib/floorplan.ts : tout texte saisi y est échappé. */}
      <div className="mt-3 overflow-x-auto border border-trait bg-blanc" dangerouslySetInnerHTML={{ __html: svg }} />
      <div className="mt-3">
        <Button variant="secondary" onClick={download}>
          <Download size={16} aria-hidden /> Télécharger le plan (SVG)
        </Button>
      </div>
    </div>
  )
}