import { SectionTabs } from '../../components/layout'

export function SettingsTabs() {
  return (
    <SectionTabs
      label="Sections des paramètres"
      items={[
        { to: '/parametres', label: 'Entreprise', end: true },
        { to: '/parametres/utilisateurs', label: 'Utilisateurs' },
        { to: '/parametres/journal', label: 'Journal' },
      ]}
    />
  )
}