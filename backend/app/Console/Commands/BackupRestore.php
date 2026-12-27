<?php

declare(strict_types=1);

namespace App\Console\Commands;

use App\Services\BackupService;
use Illuminate\Console\Command;

/**
 * Restaure la base et les fichiers privés depuis une sauvegarde. DESTRUCTIF : remplace la base actuelle. Garde-fous :
 * la sauvegarde est vérifiée d'abord, une sauvegarde de sécurité de l'état actuel est faite avant, une confirmation est
 * demandée, et en production l'option --force est exigée.
 */
final class BackupRestore extends Command
{
    protected $signature = 'btp:restore {backup : Nom du dossier de sauvegarde (voir btp:backup-verify --all)} {--force : Sans confirmation, et obligatoire en production}';

    protected $description = 'Restaure la base et les fichiers privés depuis une sauvegarde (remplace l’état actuel)';

    public function handle(BackupService $backups): int
    {
        $name = (string) $this->argument('backup');

        if ($this->laravel->isProduction() && ! $this->option('force')) {
            $this->error('En production, la restauration exige --force : elle remplace toutes les données actuelles.');

            return self::FAILURE;
        }

        $problems = $backups->verify($name);
        if ($problems !== []) {
            $this->error('Sauvegarde non valide, restauration refusée : '.implode(' ', $problems));

            return self::FAILURE;
        }

        if (! $this->option('force') && ! $this->confirm("Remplacer TOUTES les données actuelles par la sauvegarde {$name} ?", false)) {
            $this->line('Restauration annulée.');

            return self::FAILURE;
        }

        try {
            // Filet de sécurité : l'état actuel est sauvegardé avant d'être remplacé.
            $safety = $backups->create('avant-restauration');
            $this->line('Sauvegarde de sécurité de l’état actuel : '.$safety['name']);
            $backups->restore($name);
        } catch (\Throwable $e) {
            $this->error('Restauration échouée : '.$e->getMessage());

            return self::FAILURE;
        }

        $this->info("Restauration terminée depuis {$name}. Vérifiez l’application avant de reprendre l’activité.");

        return self::SUCCESS;
    }
}
