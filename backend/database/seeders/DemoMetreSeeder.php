<?php

declare(strict_types=1);

namespace Database\Seeders;

use App\Models\MetreLine;
use Illuminate\Database\Seeder;

/**
 * Lignes de métré de DÉMONSTRATION (mêmes que le frontend). Données fictives. Chaque instantané est celui que
 * le serveur calcule pour les pièces de démonstration (vérifié par DemoMetreSeederTest).
 * Les identifiants sont FIXES et identiques à ceux de src/services/metre.ts.
 * À lancer APRÈS DemoWorksSeeder et DemoProjectsSeeder. Refuse de s'exécuter en production.
 */
final class DemoMetreSeeder extends Seeder
{
    private const PROJECT = 'd3a20000-0000-4000-8000-000000000001';

    public function run(): void
    {
        if (app()->isProduction()) {
            $this->command?->error('Métré de démonstration refusé en production.');

            return;
        }

        $room = static fn (int $n): string => sprintf('d3a40000-0000-4000-8000-%012d', $n);
        $item = static fn (int $n): string => sprintf('d3a90000-0000-4000-8000-%012d', $n);

        $lines = [
            [1, $item(3), $room(1), 'room_floor_area', [], 30.72, 'm2', 'L × l', ['L' => 6.4, 'l' => 4.8], 'calculee', 'calculee', null],
            [2, $item(4), $room(1), 'room_wall_area', [], 57.95, 'm2', 'P × H − ouvertures', ['P' => 22.4, 'H' => 2.8, 'ouvertures' => 4.77], 'calculee', 'calculee', null],
            [3, $item(4), $room(2), 'room_wall_area', [], 36.08, 'm2', 'P × H − ouvertures', ['P' => 13.4, 'H' => 2.8, 'ouvertures' => 1.44], 'a_verifier', 'a_verifier', null],
            [4, $item(2), null, 'manual', ['value' => 2.5], 2.5, 'm3', 'Saisie manuelle', [], 'a_verifier', 'a_verifier', 'Estimation provisoire, à confirmer sur plan.'],
        ];

        MetreLine::unguarded(function () use ($lines): void {
            foreach ($lines as [$n, $itemId, $roomId, $method, $inputs, $value, $unit, $formula, $params, $resultStatus, $status, $note]) {
                $recorded = $n === 4 ? '2026-10-15 08:00:00' : '2026-10-14 08:00:00';
                MetreLine::query()->updateOrCreate(['id' => sprintf('d3ac0000-0000-4000-8000-%012d', $n)], [
                    'project_id' => self::PROJECT, 'work_item_id' => $itemId, 'room_id' => $roomId, 'method' => $method,
                    'inputs' => $inputs,
                    'result' => ['value' => $value, 'unit' => $unit, 'formula' => $formula, 'params' => $params, 'status' => $resultStatus, 'manual' => $method === 'manual'],
                    'quantity' => $value, 'unit' => $unit, 'status' => $status, 'note' => $note,
                    'recorded_by_name' => 'Njaka Rabe', 'recorded_at' => $recorded,
                    // Un horodatage par ligne : la liste reste dans l'ordre de saisie.
                    'created_at' => date('Y-m-d H:i:s', strtotime($recorded) + $n),
                ]);
            }
        });
    }
}
