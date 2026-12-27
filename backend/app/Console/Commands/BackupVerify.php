<?php

declare(strict_types=1);

namespace App\Console\Commands;

use App\Services\BackupService;
use Illuminate\Console\Command;

/** Relit chaque fichier d'une sauvegarde (ou de toutes) et compare les empreintes. */
final class BackupVerify extends Command
{
    protected $signature = 'btp:backup-verify {backup? : Nom du dossier de sauvegarde (défaut : la plus récente)} {--all : Vérifier toutes les sauvegardes}';

    protected $description = 'Vérifie l’intégrité d’une sauvegarde (empreintes SHA-256, archives lisibles)';

    public function handle(BackupService $backups): int
    {
        $all = $backups->all();
        if ($all === []) {
            $this->error('Aucune sauvegarde trouvée.');

            return self::FAILURE;
        }

        $names = $this->option('all') ? $all : [$this->argument('backup') ?? $all[0]];
        $failed = 0;
        foreach ($names as $name) {
            $problems = $backups->verify((string) $name);
            if ($problems === []) {
                $this->info("{$name} : intacte");
            } else {
                $failed++;
                $this->error("{$name} : ".implode(' ', $problems));
            }
        }

        return $failed === 0 ? self::SUCCESS : self::FAILURE;
    }
}
