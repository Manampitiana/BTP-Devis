<?php

declare(strict_types=1);

namespace Database\Seeders;

use App\Models\Level;
use App\Models\Project;
use App\Models\Room;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

/**
 * Projets, niveaux et pièces de DÉMONSTRATION (mêmes que le frontend). Données fictives.
 * Les identifiants sont FIXES et identiques à ceux de src/services/projects.ts et structure.ts :
 * les devis, factures et dépenses simulés du frontend y renvoient tant qu'ils ne sont pas branchés.
 * À lancer APRÈS DemoClientsSeeder. Refuse de s'exécuter en production.
 */
final class DemoProjectsSeeder extends Seeder
{
    private const CLIENT_1 = 'd3a10000-0000-4000-8000-000000000001';

    private const CLIENT_2 = 'd3a10000-0000-4000-8000-000000000002';

    private const CLIENT_3 = 'd3a10000-0000-4000-8000-000000000003';

    public function run(): void
    {
        if (app()->isProduction()) {
            $this->command?->error('Projets de démonstration refusés en production.');

            return;
        }

        $projects = [
            [
                'id' => 'd3a20000-0000-4000-8000-000000000001', 'reference' => 'P-2026-001', 'name' => 'Maison familiale Antsirabe',
                'type' => 'construction_neuve', 'description' => 'Maison individuelle en R+1, fondations sur semelles filantes.',
                'client_id' => self::CLIENT_1, 'site_address' => 'Lot 112, Ambohijatovo, Antsirabe',
                'planned_start' => '2026-10-01', 'planned_end' => '2027-03-31', 'actual_start' => '2026-10-05',
                'surface_m2' => 140, 'levels_count' => 2, 'manager' => 'Njaka Rabe', 'status' => 'en_cours', 'created_at' => '2026-09-20',
            ],
            [
                'id' => 'd3a20000-0000-4000-8000-000000000002', 'reference' => 'P-2026-002', 'name' => 'Extension immeuble Zital',
                'type' => 'extension', 'client_id' => self::CLIENT_2, 'site_address' => 'Immeuble Zital, Ankorondrano, Antananarivo',
                'planned_start' => '2027-01-15', 'planned_end' => '2027-08-30',
                'surface_m2' => 320, 'levels_count' => 3, 'manager' => 'Tiana Raharison', 'status' => 'etude', 'created_at' => '2026-10-02',
            ],
            [
                'id' => 'd3a20000-0000-4000-8000-000000000003', 'reference' => 'P-2026-003', 'name' => 'Rénovation maison Tanambao',
                'type' => 'renovation', 'description' => 'Reprise de la toiture, des revêtements et de la plomberie.',
                'client_id' => self::CLIENT_3, 'site_address' => 'Tanambao V, Toamasina',
                'planned_start' => '2026-12-01', 'planned_end' => '2027-02-15',
                'surface_m2' => 85, 'levels_count' => 1, 'status' => 'valide', 'created_at' => '2026-10-25',
            ],
            [
                'id' => 'd3a20000-0000-4000-8000-000000000004', 'reference' => 'P-2026-004', 'name' => 'Clôture et portail',
                'type' => 'construction_neuve', 'client_id' => self::CLIENT_2, 'site_address' => 'Immeuble Zital, Ankorondrano, Antananarivo',
                'status' => 'brouillon', 'created_at' => '2026-11-10',
            ],
        ];

        $levels = [
            ['id' => 'd3a30000-0000-4000-8000-000000000001', 'project_id' => $projects[0]['id'], 'name' => 'Rez-de-chaussée', 'position' => 1],
            ['id' => 'd3a30000-0000-4000-8000-000000000002', 'project_id' => $projects[0]['id'], 'name' => 'Étage 1', 'position' => 2],
        ];

        $rooms = [
            [
                'id' => 'd3a40000-0000-4000-8000-000000000001', 'project_id' => $projects[0]['id'], 'level_id' => $levels[0]['id'], 'name' => 'Séjour',
                'length' => 6.4, 'width' => 4.8, 'height' => 2.8,
                'openings' => [
                    ['id' => 'o1', 'label' => 'Porte d’entrée', 'width' => 0.9, 'height' => 2.1, 'quantity' => 1],
                    ['id' => 'o2', 'label' => 'Fenêtre', 'width' => 1.2, 'height' => 1.2, 'quantity' => 2],
                ],
                'source' => 'releve_chantier', 'status' => 'validee', 'recorded_by_name' => 'Njaka Rabe',
                'recorded_at' => '2026-10-12 08:00:00', 'validated_at' => '2026-10-14 08:00:00',
            ],
            [
                'id' => 'd3a40000-0000-4000-8000-000000000002', 'project_id' => $projects[0]['id'], 'level_id' => $levels[0]['id'], 'name' => 'Cuisine',
                'length' => 3.5, 'width' => 3.2, 'height' => 2.8,
                'openings' => [['id' => 'o3', 'label' => 'Fenêtre', 'width' => 1.2, 'height' => 1.2, 'quantity' => 1]],
                'source' => 'plan', 'source_note' => 'Plan architecte, indice B', 'status' => 'a_verifier', 'recorded_by_name' => 'Njaka Rabe',
                'recorded_at' => '2026-10-12 08:00:00',
            ],
            [
                'id' => 'd3a40000-0000-4000-8000-000000000003', 'project_id' => $projects[0]['id'], 'level_id' => $levels[1]['id'], 'name' => 'Chambre 1',
                'length' => 4, 'width' => 3.5, 'height' => 2.7,
                'openings' => [['id' => 'o4', 'label' => 'Fenêtre', 'width' => 1.2, 'height' => 1.2, 'quantity' => 1]],
                'source' => 'estimation', 'status' => 'brouillon', 'recorded_by_name' => 'Njaka Rabe',
                'recorded_at' => '2026-10-13 08:00:00',
            ],
        ];

        DB::transaction(function () use ($projects, $levels, $rooms): void {
            Project::unguarded(function () use ($projects): void {
                foreach ($projects as $data) {
                    Project::query()->updateOrCreate(['id' => $data['id']], $data + ['is_demo' => true]);
                }
            });
            Level::unguarded(function () use ($levels): void {
                foreach ($levels as $data) {
                    Level::query()->updateOrCreate(['id' => $data['id']], $data);
                }
            });
            Room::unguarded(function () use ($rooms): void {
                foreach ($rooms as $data) {
                    Room::query()->updateOrCreate(['id' => $data['id']], $data);
                }
            });

            // Le compteur de références repart après les projets de démonstration (P-2026-004).
            DB::table('project_sequences')->updateOrInsert(['year' => 2026], ['last_number' => 4]);
        });
    }
}
