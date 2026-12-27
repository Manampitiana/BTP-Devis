# Mise en service : données réelles, premier administrateur, comptes

Ce document répond à trois questions : que devient la démonstration quand l'outil sert pour de vrai, comment se
connecte-t-on la toute première fois sans inscription, et comment ajouter les utilisateurs.

Toutes les commandes `php artisan` se lancent dans le dossier `backend`, celles de `npm` dans `frontend`.

## 1. La démonstration et les vraies données ne se mélangent jamais

- Les données de démonstration (clients, projets, devis, factures, dépenses, comptes `…@exemple.mg` au mot de passe
  `demo1234`) ne sont créées que par les « seeders » `Demo…`, c'est-à-dire par `php artisan migrate:fresh --seed`.
- **Chaque seeder de démonstration refuse de s'exécuter si `APP_ENV=production`.** Une base de production n'en reçoit donc jamais.
- Chaque donnée de démonstration porte un drapeau `is_demo`, et l'interface l'indique (par exemple « Profil de
  démonstration » dans Paramètres).
- Règle d'organisation : **deux bases distinctes**. Celle de développement (avec la démonstration, que l'on peut effacer
  à volonté avec `migrate:fresh --seed`) et celle de production (vide au départ). Le cahier des charges demande
  d'ailleurs des environnements séparés (section 15).
- Il n'existe volontairement **pas** de commande qui « nettoie » les données de démonstration d'une base mélangée : elle
  risquerait d'effacer de vraies données. Pour passer en production, partir d'une **base neuve**.

Contrôle à faire sur la base de production (doit afficher 0 et 0) :

```powershell
php artisan tinker --execute="echo App\Models\User::where('is_demo', true)->count() . ' ' . App\Models\Project::where('is_demo', true)->count();"
```

## 2. Pas d'inscription : le premier administrateur se crée sur le serveur

L'application n'a **aucune page d'inscription** et aucune route publique qui crée un compte (c'est vérifié par un test).
C'est voulu : les comptes ouvrent l'accès à des devis, des prix et des données de clients, donc seul un administrateur les
crée (cahier des charges, 5.1 : « invitation des utilisateurs »).

Sur une base vide, personne ne peut encore se connecter. La personne qui installe l'application crée le premier
administrateur **en console** :

```powershell
php artisan btp:create-admin --name="Prénom Nom" --email=admin@votre-entreprise.mg
```

- La commande affiche un **mot de passe provisoire, une seule fois** : le noter tout de suite.
- Il n'est jamais enregistré en clair ni écrit dans le journal. Aucune option ne permet de le choisir (il resterait
  dans l'historique du terminal).
- À la première connexion, l'interface oblige à le changer (10 caractères au moins, avec lettres et chiffres). Tant que
  c'est fait, rien d'autre n'est accessible.

### Mot de passe oublié (aucun e-mail de réinitialisation n'existe encore)

```powershell
php artisan btp:reset-password admin@votre-entreprise.mg
```

Remet un nouveau mot de passe provisoire (changement obligatoire) et **ferme toutes les connexions ouvertes** du compte.
Ni cette commande ni la précédente ne sont accessibles depuis le navigateur : il faut un accès au serveur.

## 3. Ajouter les autres utilisateurs

Une fois connecté, l'administrateur ouvre **Paramètres, Utilisateurs** :

1. il saisit le nom, l'adresse e-mail et le **profil** (administrateur, responsable BTP, métreur, commercial, comptable, magasinier, client) ;
2. l'application affiche un mot de passe provisoire **une seule fois** : le transmettre à la personne par un canal sûr ;
3. à sa première connexion, la personne doit choisir son propre mot de passe.

Un administrateur peut suspendre un compte (la personne ne peut plus se connecter) sans perdre son historique.

**Compte « client » (portail)** : le créer avec le profil *Client* et le rattacher à la fiche du client concerné ; il ne voit
alors que ses propres projets, devis émis et factures émises. Il n'y a pas d'auto-inscription non plus pour les clients.

## 4. Mise en service, dans l'ordre

Serveur : PHP 8.3 ou plus, MariaDB, serveur web en HTTPS, Composer.

1. Copier le code, puis `composer install --no-dev --optimize-autoloader` dans `backend`.
2. Créer le fichier `backend\.env` à partir de `.env.example` avec au minimum :
   ```
   APP_ENV=production
   APP_DEBUG=false
   APP_URL=https://api.votre-domaine.mg
   FRONTEND_URL=https://devis.votre-domaine.mg
   DB_CONNECTION=mariadb
   DB_HOST=…  DB_DATABASE=…  DB_USERNAME=…  DB_PASSWORD=…
   BTP_BACKUP_PATH=…  (emplacement HORS du serveur)
   ```
   `APP_DEBUG=true` en production affiche des détails internes aux visiteurs : ne jamais le laisser. `FRONTEND_URL` est
   **obligatoire** : sans elle, le navigateur refuse les appels de l'interface (restriction CORS).
3. `php artisan key:generate`
4. `php artisan migrate --force` (crée les tables, sans aucune donnée de démonstration).
5. Facultatif : `php artisan db:seed --class=ReferenceLotsSeeder --force` ajoute les 12 lots de la bibliothèque indicative
   (préparation, terrassement, fondations… réception), **sans prix, dosage ni recette**. On peut aussi les saisir à la main.
6. `php artisan btp:create-admin --name="…" --email=…` (point 2).
7. `php artisan config:cache` puis `php artisan route:cache`.
8. Interface : dans `frontend`, définir `VITE_API_URL=https://api.votre-domaine.mg/api/v1` (fichier `.env.production`), puis
   `npm run build`, et publier le dossier `dist` derrière un serveur web en HTTPS qui renvoie `index.html` pour toute
   adresse inconnue.
9. Planificateur et sauvegardes : voir `docs/SAUVEGARDE.md` (tâche planifiée chaque minute, dossier de sauvegarde hors du serveur,
   **test de restauration avant d'ouvrir à des utilisateurs**).

## 5. Première journée d'un administrateur (ordre conseillé)

1. Se connecter, changer le mot de passe.
2. **Paramètres, Entreprise** : nom, adresse, téléphone, NIF et STAT si nécessaires, mention de pied de page. Tant que ce
   n'est pas fait, les documents portent le profil fictif « Entreprise démo BTP ».
3. **Utilisateurs** : créer les comptes de l'équipe (point 3).
4. **Clients** : saisir les vrais clients.
5. **Catalogue** : fournisseurs, matériaux (unité d'achat et d'usage, **prix datés avec source**), tarifs de main-d'œuvre.
6. **Ouvrages et recettes** : saisir les compositions. Aucun dosage n'est fourni par l'application : c'est à
   l'entreprise de les documenter et de les **faire valider par un professionnel** (cahier des charges, 6.4 et 6.5).
7. Ensuite seulement : projets, métrés, devis.

## 6. À savoir

- Les taxes, remises et frais généraux sont des **paramètres saisis par devis** : l'application n'impose aucun taux fiscal.
  Leur choix doit être vérifié par un professionnel compétent.
- Fournir une autre origine d'interface (par exemple un second domaine) : l'ajouter à `FRONTEND_URL`, séparée par une virgule.
- Ce document ne remplace ni une revue de sécurité de l'hébergement, ni la décision sur le multi-entreprise (le profil
  d'entreprise est unique aujourd'hui, les données ne sont pas isolées par organisation).