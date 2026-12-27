import { SectionTabs } from '../../components/layout'

export function CatalogTabs() {
  return (
    <SectionTabs
      label="Sections du catalogue"
      items={[
        { to: '/catalogue', label: 'Matériaux', end: true },
        { to: '/catalogue/ouvrages', label: 'Ouvrages' },
        { to: '/catalogue/main-oeuvre', label: 'Main-d’œuvre' },
        { to: '/catalogue/fournisseurs', label: 'Fournisseurs' },
      ]}
    />
  )
}