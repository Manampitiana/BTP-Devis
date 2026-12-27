<?php

declare(strict_types=1);

namespace App\Services;

use Illuminate\Support\Facades\DB;

/**
 * Compteur de références (MAT-001, ...). À appeler DANS la transaction qui crée l'objet : la ligne du
 * compteur est verrouillée jusqu'à la fin, donc deux créations simultanées ne partagent jamais un numéro,
 * et une création annulée ne laisse pas de trou.
 */
final class Counter
{
    public function next(string $name): int
    {
        DB::table('counters')->insertOrIgnore(['name' => $name, 'value' => 0]);
        $last = (int) DB::table('counters')->where('name', $name)->lockForUpdate()->value('value');
        $next = $last + 1;
        DB::table('counters')->where('name', $name)->update(['value' => $next]);

        return $next;
    }
}
