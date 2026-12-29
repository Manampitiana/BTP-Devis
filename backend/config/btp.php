<?php

declare(strict_types=1);

return [
    /*
     * Fuseau horaire de l'entreprise (Madagascar, UTC+3). La base et l'application restent en UTC :
     * ce fuseau ne sert qu'à décider de la date « du jour » (dates réelles d'un projet, échéances)
     * et à afficher des dates (AAAA-MM-JJ) à partir d'un horodatage.
     */
    'timezone' => env('BTP_TIMEZONE', 'Indian/Antananarivo'),

    /*
     * Adresse de l'interface, utilisée dans les e-mails (lien de réinitialisation). Obligatoire en production.
     * FRONTEND_URL peut contenir plusieurs adresses séparées par des virgules : la première sert aux liens.
     */
    'frontend_url' => rtrim(trim(explode(',', (string) env('FRONTEND_URL', ''))[0]) ?: 'http://localhost:5173', '/'),

    /*
     * Sauvegarde et restauration (cahier des charges, 15 et CA-14). Une sauvegarde = un dossier daté contenant la base
     * (database.sql.gz ou database.sqlite.gz), les fichiers privés (files.tar.gz) et manifest.json (empreintes SHA-256).
     * Garder les sauvegardes HORS du serveur d'application (disque ou emplacement séparé) : une copie sur la même machine
     * ne protège pas d'une panne de cette machine.
     */
    'backup' => [
        'path' => env('BTP_BACKUP_PATH', storage_path('backups')),
        // Nombre de sauvegardes conservées (les plus anciennes sont supprimées après une sauvegarde réussie).
        'keep' => (int) env('BTP_BACKUP_KEEP', 14),
        // Fichiers privés à sauvegarder (plans, justificatifs, preuves de paiement).
        'files_path' => env('BTP_BACKUP_FILES_PATH', storage_path('app/private')),
        // Programmes MySQL / MariaDB (chemin complet si absents du PATH, ex. C:\xampp\mysql\bin\mysqldump.exe).
        'mysqldump' => env('BTP_MYSQLDUMP', 'mysqldump'),
        'mysql' => env('BTP_MYSQL', 'mysql'),
        // Heure quotidienne de la sauvegarde planifiée (fuseau de l'entreprise).
        'time' => env('BTP_BACKUP_TIME', '02:00'),
    ],
];
