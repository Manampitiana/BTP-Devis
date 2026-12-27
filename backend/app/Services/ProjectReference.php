<?php

declare(strict_types=1);

namespace App\Services;

use App\Support\LocalDate;
use Illuminate\Support\Facades\DB;

/**
 * Attribue la référence « P-AAAA-NNN » d'un projet. À appeler DANS la transaction qui crée le projet :
 * la ligne de l'année est verrouillée jusqu'à la fin, donc deux créations simultanées ne partagent jamais
 * un numéro, et une création annulée ne laisse pas de trou.
 */
final class ProjectReference
{
    public function next(): string
    {
        $year = LocalDate::year();

        DB::table('project_sequences')->insertOrIgnore(['year' => $year, 'last_number' => 0]);
        $last = (int) DB::table('project_sequences')->where('year', $year)->lockForUpdate()->value('last_number');
        $next = $last + 1;
        DB::table('project_sequences')->where('year', $year)->update(['last_number' => $next]);

        return sprintf('P-%d-%03d', $year, $next);
    }
}
