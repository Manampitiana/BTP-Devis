;(globalThis as any).window = globalThis
;(globalThis as any).sessionStorage = { _s: {} as Record<string, string>, getItem(k: string) { return this._s[k] ?? null }, setItem(k: string, v: string) { this._s[k] = v }, removeItem(k: string) { delete this._s[k] } }
import { authService, DEMO_PASSWORD } from '../src/services/auth'
import { auditService } from '../src/services/audit'
import { session } from '../src/services/session'
import { clientsService } from '../src/services/clients'
import { projectsService } from '../src/services/projects'
import { estimatesService } from '../src/services/estimates'
import { invoicesService } from '../src/services/invoices'
import { organizationService } from '../src/services/organization'
import { canUser, homePath, roleCan } from '../src/lib/permissions'

let fails = 0
const eq = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) fails++
  console.log(ok ? 'OK  ' : 'FAIL', label, ok ? '' : `\n     obtenu ${JSON.stringify(got)}\n     attendu ${JSON.stringify(want)}`)
}
const refused = async (label: string, fn: () => Promise<unknown>, contains = 'refusé') => {
  try { await fn(); eq(label, 'autorisé', 'refusé') } catch (e) { eq(label, (e as Error).message.includes(contains), true) }
}
const as = (email: string) => authService.login(email, DEMO_PASSWORD)

async function main() {
  // --- droits (cahier des charges, section 3) ---
  eq('admin : tout', roleCan('admin', 'administrer', 'users'), true)
  eq('responsable valide les devis', roleCan('responsable', 'valider', 'estimates'), true)
  eq('commercial ne valide pas les devis', roleCan('commercial', 'valider', 'estimates'), false)
  eq('métreur ne voit pas les factures', roleCan('metreur', 'consulter', 'invoices'), false)
  eq('comptable valide les factures et paiements', [roleCan('comptable', 'valider', 'invoices'), roleCan('comptable', 'valider', 'payments')], [true, true])
  eq('magasinier : catalogue seulement', ['clients', 'projects', 'estimates', 'invoices'].map((r) => roleCan('magasinier', 'consulter', r as any)), [false, false, false, false])
  eq('client : lecture seule, pas de création', [roleCan('client', 'consulter', 'estimates'), roleCan('client', 'creer', 'estimates'), roleCan('client', 'consulter', 'catalog')], [true, false, false])
  eq('compte suspendu : aucun droit', canUser({ role: 'admin', active: false }, 'consulter', 'clients'), false)
  eq('pages d’accueil', ['admin', 'responsable', 'metreur', 'commercial', 'comptable', 'magasinier', 'client'].map((r) => homePath(r as any)), ['/', '/', '/projets', '/', '/', '/catalogue', '/projets'])

  // --- connexion ---
  await refused('mauvais mot de passe', () => authService.login('admin@exemple.mg', 'faux'), 'incorrect')
  await refused('compte inconnu : même message', () => authService.login('personne@exemple.mg', DEMO_PASSWORD), 'incorrect')
  for (let i = 0; i < 4; i++) await authService.login('metreur@exemple.mg', 'x').catch(() => {})
  await refused('5e échec : blocage', () => authService.login('metreur@exemple.mg', 'x'), 'Trop de tentatives')
  await refused('même le bon mot de passe est refusé pendant le blocage', () => authService.login('metreur@exemple.mg', DEMO_PASSWORD), 'Trop de tentatives')

  // --- administrateur ---
  const admin = await as('admin@exemple.mg')
  eq('connexion admin', [admin.role, session.get()?.id], ['admin', 'u-admin'])
  const users = await authService.listUsers()
  eq('7 comptes de démonstration', users.length, 7)
  await refused('on ne peut pas se suspendre soi-même', () => authService.setActive('u-admin', false), 'propre compte')
  await refused('le dernier admin ne peut pas être rétrogradé', () => authService.updateUser('u-admin', { name: 'x', email: 'admin@exemple.mg', role: 'responsable' }), 'propre profil')
  await refused('compte client sans client rattaché', () => authService.createUser({ name: 'Test', email: 't@exemple.mg', role: 'client' }), 'rattaché')
  const created = await authService.createUser({ name: 'Nouveau', email: 'nouveau@exemple.mg', role: 'comptable' })
  await refused('e-mail déjà utilisé', () => authService.createUser({ name: 'Dup', email: 'NOUVEAU@exemple.mg', role: 'metreur' }), 'déjà')
  await authService.setActive(created.id, false)
  await refused('compte suspendu ne peut pas se connecter', () => authService.login('nouveau@exemple.mg', DEMO_PASSWORD), 'suspendu')
  const log = await auditService.list()
  eq('audit : création, suspension et connexions tracées', ['utilisateur.cree', 'utilisateur.suspendu', 'auth.connexion', 'auth.echec'].every((a) => log.some((e) => e.action === a)), true)
  eq('audit : aucun mot de passe enregistré', log.some((e) => JSON.stringify(e).includes(DEMO_PASSWORD)), false)
  await organizationService.update({ name: 'Test SARL', address: 'Lot 1' })
  eq('audit : modification de l’entreprise', (await auditService.list())[0].action, 'parametres.entreprise')

  // --- métreur : droits côté « serveur » ---
  await authService.logout()
  eq('déconnexion : plus de session', session.get(), null)
  await refused('anonyme : pas de liste d’utilisateurs', () => authService.listUsers())
  await as('responsable@exemple.mg')
  await refused('responsable : pas d’accès aux utilisateurs', () => authService.listUsers())
  await refused('responsable : pas d’accès au journal', () => auditService.list())
  await refused('responsable : pas de paramètres entreprise', () => organizationService.update({ name: 'X', address: 'Y' }))
  await authService.logout()

  await as('commercial@exemple.mg')
  await refused('commercial : ne peut pas émettre un devis (valider)', () => estimatesService.setStatus('d3ad0000-0000-4000-8000-000000000001', 'd3ae0000-0000-4000-8000-000000000011', 'accepte').then(() => estimatesService.setStatus('x', 'y', 'envoye')))
  await refused('commercial : ne peut pas émettre une facture', () => invoicesService.emit('d3b10000-0000-4000-8000-000000000003'))
  await refused('commercial : ne peut pas enregistrer un paiement', () => invoicesService.addPayment('d3b10000-0000-4000-8000-000000000002', { amount: 1000, date: '2026-11-21', method: 'especes', status: 'confirme' }))
  await authService.logout()

  await as('comptable@exemple.mg')
  await refused('comptable : ne peut pas créer un devis', () => estimatesService.create({ projectId: 'd3a20000-0000-4000-8000-000000000003', title: 'Test' }))
  await invoicesService.addPayment('d3b10000-0000-4000-8000-000000000002', { amount: 1000, date: '2026-11-21', method: 'especes', status: 'confirme' })
  eq('comptable : peut enregistrer un paiement', (await invoicesService.get('d3b10000-0000-4000-8000-000000000002'))!.payments.some((p) => p.amount === 1000), true)
  await authService.logout()

  // --- portail client : isolation des données ---
  const client = await as('client@exemple.mg')
  eq('client rattaché à Famille Rasoamanana', client.clientId, 'd3a10000-0000-4000-8000-000000000003')
  eq('client : un seul client visible (le sien)', (await clientsService.list({ includeArchived: true })).map((c) => c.id), ['d3a10000-0000-4000-8000-000000000003'])
  eq('client : fiche d’un autre client introuvable', await clientsService.get('d3a10000-0000-4000-8000-000000000001'), null)
  eq('client : seulement ses projets', (await projectsService.list({ includeArchived: true })).map((p) => p.id), ['d3a20000-0000-4000-8000-000000000003'])
  eq('client : projet d’un autre client introuvable', await projectsService.get('d3a20000-0000-4000-8000-000000000001'), null)
  const ests = await estimatesService.list()
  eq('client : seulement ses devis (D-2026-003)', ests.map((e) => e.number), ['D-2026-003'])
  eq('client : devis d’un autre client introuvable', await estimatesService.get('d3ad0000-0000-4000-8000-000000000001'), null)
  const invs = await invoicesService.list()
  eq('client : factures émises seulement (pas le brouillon F-003)', invs.map((r) => r.invoice.number).sort(), ['F-2026-001', 'F-2026-002'])
  eq('client : le brouillon est introuvable', await invoicesService.get('d3b10000-0000-4000-8000-000000000003'), null)
  await refused('client : ne peut pas créer de facture', () => invoicesService.create({ estimateId: 'd3ad0000-0000-4000-8000-000000000003', kind: 'acompte', amount: 1 }))
  await refused('client : ne peut pas accepter/modifier un devis', () => estimatesService.setStatus('d3ad0000-0000-4000-8000-000000000003', 'd3ae0000-0000-4000-8000-000000000031', 'refuse'))
  await authService.logout()

  // brouillons et versions en cours cachés au client : on ajoute une version brouillon à D-003 côté responsable
  await as('responsable@exemple.mg')
  const before = (await estimatesService.get('d3ad0000-0000-4000-8000-000000000003'))!
  await estimatesService.createVersion('d3ad0000-0000-4000-8000-000000000003')
  const after = (await estimatesService.get('d3ad0000-0000-4000-8000-000000000003'))!
  eq('responsable voit la nouvelle version brouillon', [before.versions.length, after.versions.length], [1, 2])
  await authService.logout()
  await as('client@exemple.mg')
  const view = (await estimatesService.get('d3ad0000-0000-4000-8000-000000000003'))!
  eq('client ne voit pas la version brouillon', [view.versions.length, view.versions[0].status], [1, 'accepte'])
  await authService.logout()

  // restauration de session
  await as('admin@exemple.mg')
  session.set(null)
  eq('restauration de la session après rechargement', (await authService.restore())?.id, 'u-admin')

  console.log(fails === 0 ? '\nTOUT EST OK' : `\n${fails} ÉCHEC(S)`)
  process.exit(fails ? 1 : 0)
}
main()