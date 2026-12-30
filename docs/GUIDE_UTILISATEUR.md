# BTP Devis Manager : torolalana ho an’ny mpampiasa

Amin’ny teny frantsay ny anaran’ny menu sy bokotra, mitovy amin’ny hita eo amin’ny écran.

## 1. Miditra sy mivoaka

- Sokafy ny adiresin’ny logiciel, ampidiro ny **Adresse e-mail** sy **Mot de passe**, dia **Se connecter**.
- Very ny mot de passe: **Mot de passe oublié ?**, dia sokafy ny lien voaray amin’ny e-mail. 60 minitra no faharetany, ary indray mandeha ihany.
- Hivoaka: **Se déconnecter**, ambany havia.

Tsy mitovy ny menu hitan’ny tsirairay, fa arakaraka ny andraikiny (rôle).

## 2. Fanomanana (indray mandeha)

1. **Paramètres** → entreprise: anarana, adresse, téléphone, e-mail, NIF, STAT, logo (PNG na JPEG, 200 Ko).
2. **Modalités de règlement**: laharana MVola, compte banky. Miseho eo amin’ny facture izy.
3. **Paramètres** → utilisateurs: mamorona compte isaky ny olona. Aza mifampizara compte.
4. **Catalogue** → fournisseurs, matériaux (unité sy conversion), prix (daty sy loharano), main-d’œuvre.
5. **Catalogue** → ouvrages, ary ny **recette** an’ny tsirairay. Tokony hohamarinin’ny teknisianina ny recette vao atao validée: tsy manome dosage ny logiciel.

## 3. Ny dingana: client hatramin’ny paiement

### Client sy projet
1. **Clients**: fiche vaovao (téléphone na e-mail no tsy maintsy misy iray farafahakeliny).
2. **Projets**: projet vaovao, safidio ny client, soraty ny adiresin’ny chantier.
3. Ao amin’ny projet: ampio **niveau**, avy eo **pièces** (lavany, sakany, haavony amin’ny mètre) sy **ouvertures**.
4. **Fichiers joints**: plans sy sary (PDF, JPG, PNG, 10 Mo).

### Métré
- Ampio ligne isaky ny ouvrage, ary safidio ny fomba kajy (surface au sol, surface des murs, volume, sns).
- Jereo ny **Calcul** aseho: izy no porofo ny quantité.
- Tsy miditra amin’ny devis ny métré **Brouillon**, **À vérifier** na **Rejetée**. Ny ouvrage structurel dia tsy maintsy **Validée**.

### Devis
1. **Devis** → devis vaovao ho an’ny projet.
2. **Importer depuis le métré**, avy eo ampio ny main-d’œuvre, transport sns amin’ny **Ajouter une ligne**.
3. Fenoy ny **Frais**, **Remise**, **Taxe** ary **Valable jusqu’au**, dia **Enregistrer**.
4. **Soumettre à validation** → **Émettre au client**. **Tsy azo ovaina intsony** aorian’izay.
5. Araka ny valin’ny client: **Marquer accepté** na **Marquer refusé**.

- Hanova: **Nouvelle version**. Hahitana ny niova: **Comparer**.
- Version iray ihany no azo ekena. Ho an’ny asa fanampiny: devis vaovao.
- **Aperçu PDF**: impression na PDF, Excel, **DQE** ary **BPU**. Tsy ahitana frais généraux ny prix unitaire ao amin’ny DQE sy BPU.

### Facture sy paiement
1. **Factures**: facture avy amin’ny devis accepté (acompte, intermédiaire, solde).
2. Fenoy ny **Date d’échéance**, dia **Émettre**.
3. Rehefa nandoa ny client: soraty ny paiement, ampidiro ao amin’ny **Preuve** ny porofo. Aza atao confirmé raha tsy tonga ny vola.
4. Omeo **reçu** ny client.

### Suivi réel
- Ao amin’ny projet: soraty ny dépense tsirairay (**Engagé** = nanaovana commande, **Dépensé** = voaloa), safidio ny lot, ampio **Justificatif**.
- **Hors budget** = mihoatra ny voalazan’ny devis.

## 4. Sauvegarde (ho an’ny administrateur)

Ao amin’ny dossier `backend`:

```bash
php artisan btp:backup            # manao sauvegarde
php artisan btp:backup-verify     # manamarina ny farany
```

- Adikao **ivelan’ny ordinateur** (clé USB, Drive privé) ny `storage/backups`.
- **Aza apetraka amin’ny Git** ny sauvegarde sy ny `.env`.
- Ny `php artisan btp:restore <dossier>` dia **manolo ny données rehetra**. Andramo aloha amin’ny base andrana, araka ny `docs/SAUVEGARDE.md`.

## 5. Rehefa misy olana

| Olana | Atao |
|---|---|
| Tsy mety miditra | Hamarino fa mandeha ny `php artisan serve` sy MariaDB |
| Tsy misy olona afaka miditra intsony | `php artisan btp:reset-password e-mail@exemple.mg` |
| Lavina ny fichier | PDF, JPG, PNG ihany, 10 Mo. Jereo koa ny `upload_max_filesize` ao amin’ny `php.ini` |
| Tsy tonga ny e-mail | Jereo ny spam sy ny `MAIL_*` ao amin’ny `.env` |
| Very ny données rehefa actualisena | Tsy voafaritra ny `VITE_API_URL` (mode démonstration) |

## Fampitandremana

Vinavina ny quantité amin’ny métré. Tsy maintsy hamarinin’ny matihanina mahay ny dimensionnement structurel sy ny safidy teknika saro-pady.