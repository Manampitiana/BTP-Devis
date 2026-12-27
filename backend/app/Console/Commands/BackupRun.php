<?php

declare(strict_types=1);

namespace App\Console\Commands;

use App\Services\BackupService;
use Illuminate\Console\Command;

/** Sauvegarde la base et les fichiers privés, la VÉRIFIE aussitôt, puis supprime les plus anciennes. */
final class BackupRun extends Command
{
    protected $signature = 'btp:backup {--keep= : Nombre de sauvegardes à conserver (défaut : BTP_BACKUP_KEEP)} {--label= : Étiquette ajoutée au nom du dossier}';

    protected $description = 'Sauvegarde la base de données et les fichiers privés, vérifie la sauvegarde, supprime les plus anciennes';

    public function handle(BackupService $backups): int
    {
        try {
            $manifest = $backups->create((string) $this->option('label'));
        } catch (\Throwable $e) {
            $this->error('Sauvegarde échouée : '.$e->getMessage());

            return self::FAILURE;
        }

        // Une sauvegarde qu'on n'a pas relue n'est pas une garantie : on la contrôle tout de suite.
        $problems = $backups->verify($manifest['name']);
        if ($problems !== []) {
            $this->error('La sauvegarde '.$manifest['name'].' est invalide : '.implode(' ', $problems));

            return self::FAILURE;
        }

        $keep = $this->option('keep') !== null ? (int) $this->option('keep') : null;
        $removed = $backups->prune($keep);

        $this->info('Sauvegarde '.$manifest['name'].' créée et vérifiée ('.$manifest['driver'].', base '.number_format($manifest['database']['bytes'], 0, ',', ' ').' octets'.($manifest['files'] === null ? ', aucun fichier privé' : ', fichiers '.number_format($manifest['files']['bytes'], 0, ',', ' ').' octets').').');
        if ($removed > 0) {
            $this->line($removed.' ancienne(s) sauvegarde(s) supprimée(s).');
        }

        return self::SUCCESS;
    }
}
