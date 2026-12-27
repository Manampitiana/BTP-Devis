# Sauvegarde et restauration

Réponse au cahier des charges, section 15 et critère **CA-14** : « Une sauvegarde peut être restaurée lors d'un test
documenté. » Une sauvegarde non testée ne constitue pas une garantie de reprise : la procédure de test est au point 5.

Toutes les commandes se lancent dans le dossier `backend`.

## 1. Ce qui est sauvegardé

Une sauvegarde est un dossier daté (heure UTC), par défaut dans `backend\storage\backups\AAAAMMJJ-HHMMSS` :

| Fichier | Contenu |
|---|---|
| `database.sql.gz` (MariaDB / MySQL) ou `database.sqlite.gz` (SQLite) | toute la base : clients, projets, devis, factures, paiements, dépenses, journal d'audit |
| `files.tar.gz` | les fichiers privés (`storage\app\private` : plans, justificatifs, preuves de paiement). Absent s'il n'y en a pas |
| `manifest.json` | date, moteur, tailles et empreintes SHA-256 de chaque fichier |

Ne sont **pas** sauvegardés : le fichier `.env` (il contient les secrets : le conserver à part, dans un coffre ou
un gestionnaire de mots de passe) et le code (il est dans Git).

## 2. Configuration (`backend\.env`)

```
BTP_BACKUP_PATH=D:\Sauvegardes\btp      # emplacement HORS du serveur d'application (autre disque, partage, cloud synchronisé)
BTP_BACKUP_KEEP=14                       # nombre de sauvegardes conservées
BTP_BACKUP_TIME=02:00                    # heure de la sauvegarde quotidienne (fuseau de l'entreprise)
BTP_MYSQLDUMP=C:\xampp\mysql\bin\mysqldump.exe
BTP_MYSQL=C:\xampp\mysql\bin\mysql.exe
```

Une copie sur la même machine ne protège pas d'une panne de cette machine : `BTP_BACKUP_PATH` doit pointer ailleurs,
ou le dossier doit être copié régulièrement vers un autre emplacement.

Le mot de passe de la base n'est jamais mis dans la ligne de commande (visible dans la liste des processus) : il
est transmis au programme par la variable d'environnement `MYSQL_PWD`.

## 3. Sauvegarder

À la main :

```powershell
php artisan btp:backup
```

La commande crée la sauvegarde, la **relit aussitôt** (empreintes et archives lisibles), puis supprime les plus
anciennes au-delà de `BTP_BACKUP_KEEP`. Code de sortie 0 : sauvegarde créée **et** valide. Une sauvegarde incomplète
est supprimée, jamais laissée pour valide.

Automatiquement, chaque jour : l'application planifie `btp:backup` à `BTP_BACKUP_TIME`, mais **seulement si le système
appelle le planificateur chaque minute**.

Sous Windows (Planificateur de tâches), une fois, en administrateur :

```powershell
schtasks /Create /TN "BTP planificateur" /SC MINUTE /MO 1 /RU SYSTEM /TR "C:\xampp\php\php.exe C:\Users\manam\Desktop\Devis\backend\artisan schedule:run"
```

Sous Linux (cron) : `* * * * * cd /chemin/backend && php artisan schedule:run >> /dev/null 2>&1`.

## 4. Vérifier

```powershell
php artisan btp:backup-verify            # la plus récente
php artisan btp:backup-verify --all      # toutes
```

Contrôle l'empreinte SHA-256 de chaque fichier et que les archives se lisent jusqu'au bout. À lancer aussi après
chaque copie vers un autre emplacement.

## 5. Test de restauration (CA-14) : à faire sur une base JETABLE, au moins une fois par trimestre

Ne jamais tester sur la base de production. Procédure :

1. Créer une base vide de test (`btp_restauration_test`) et un fichier `backend\.env.restauration` qui pointe dessus (mêmes
   variables que `.env`, avec `DB_DATABASE=btp_restauration_test`). Toutes les commandes suivantes se lancent avec
   `--env=restauration` (Laravel lit alors ce fichier), par exemple `php artisan migrate --env=restauration` pour créer les tables.
2. Copier un dossier de sauvegarde récent dans le `BTP_BACKUP_PATH` de cet environnement.
3. `php artisan btp:backup-verify <nom-du-dossier> --env=restauration` : doit afficher « intacte ».
4. `php artisan btp:restore <nom-du-dossier> --env=restauration` (répondre `yes`) : la commande refuse une sauvegarde invalide,
   fait une sauvegarde de sécurité de l'état actuel, puis restaure.
5. Contrôler : se connecter, ouvrir un devis, une facture et le journal d'audit ; comparer le nombre de devis, de factures et
   le total des paiements avec la production à la date de la sauvegarde.
6. Noter la date, la durée de la restauration, le nom de la sauvegarde et le résultat dans le procès-verbal de recette.

Le dépôt contient aussi un test automatique (`tests\Feature\BackupTest.php`) qui sauvegarde une vraie base SQLite,
la détruit, la restaure et relit les données. **Il ne remplace pas l'étape 5** : il ne joue pas `mysqldump` ni `mysql`.

## 6. Restaurer en cas d'incident

```powershell
php artisan btp:backup-verify --all      # choisir la dernière sauvegarde intacte
php artisan btp:restore AAAAMMJJ-HHMMSS
```

- La restauration **remplace toutes les données actuelles** : une confirmation est demandée.
- En production, l'option `--force` est obligatoire (aucune confirmation).
- Avant de remplacer quoi que ce soit, la commande fait elle-même une sauvegarde de sécurité nommée
  `…-avant-restauration`, pour pouvoir revenir en arrière.
- Une sauvegarde d'un autre moteur de base (SQLite vers MariaDB) est refusée.
- Les fichiers privés sont restaurés par-dessus ; un fichier ajouté après la sauvegarde n'est pas supprimé.
- Les données saisies entre la dernière sauvegarde et l'incident sont **perdues** : d'où une sauvegarde quotidienne au minimum
  et, si l'activité le justifie, plus fréquente.

## 7. Limites connues

- La fréquence et la durée de conservation doivent être décidées selon la criticité et le budget (cahier des charges, 15.1).
- Les jetons d'accès (sessions) ne sont pas conservés comme garantie : après une restauration, les utilisateurs peuvent
  devoir se reconnecter.
- Pas de chiffrement des sauvegardes par l'application : chiffrer le disque ou le dossier de destination.
- Le test automatique ne couvre pas MariaDB / MySQL : voir le point 5.