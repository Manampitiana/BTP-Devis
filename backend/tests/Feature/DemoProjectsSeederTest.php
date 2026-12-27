<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Level;
use App\Models\Project;
use App\Models\Room;
use App\Models\User;
use App\Support\LocalDate;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

/**
 * Les identifiants de démonstration doivent rester identiques à ceux du frontend
 * (src/services/clients.ts, projects.ts, structure.ts), sinon les écrans simulés perdent leurs liens.
 */
final class DemoProjectsSeederTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    public function test_les_donnees_de_demonstration_ont_les_identifiants_du_frontend(): void
    {
        $this->seed(DatabaseSeeder::class);

        $this->assertSame(4, Project::query()->count());
        $this->assertSame(2, Level::query()->count());
        $this->assertSame(3, Room::query()->count());

        $project = Project::query()->findOrFail('d3a20000-0000-4000-8000-000000000001');
        $this->assertSame('P-2026-001', $project->reference);
        $this->assertSame('d3a10000-0000-4000-8000-000000000001', $project->client_id);
        $this->assertTrue($project->is_demo);
        $this->assertSame('2026-10-05', $project->actual_start?->toDateString());

        $this->assertSame('Séjour', Room::query()->findOrFail('d3a40000-0000-4000-8000-000000000001')->name);
        $this->assertSame('d3a30000-0000-4000-8000-000000000001', Room::query()->findOrFail('d3a40000-0000-4000-8000-000000000001')->level_id);
    }

    public function test_le_seeder_peut_etre_relance_sans_doublon(): void
    {
        $this->seed(DatabaseSeeder::class);
        $this->seed(DatabaseSeeder::class);

        $this->assertSame(4, Project::query()->count());
        $this->assertSame(3, Room::query()->count());
        $this->assertSame(7, User::query()->count());
    }

    public function test_le_compteur_de_references_repart_apres_les_projets_de_demonstration(): void
    {
        $this->seed(DatabaseSeeder::class);
        $this->actingAsRole(\App\Enums\Role::Responsable);

        $client = \App\Models\Client::query()->firstOrFail();
        $reference = $this->postJson('/api/v1/projects', [
            'name' => 'Après la démo', 'type' => 'renovation', 'clientId' => $client->id, 'siteAddress' => 'Antsirabe',
        ])->assertCreated()->json('data.reference');

        // Les projets de démonstration portent des références de 2026 : le numéro suit seulement cette année-là.
        $expected = LocalDate::year() === 2026 ? 'P-2026-005' : sprintf('P-%d-001', LocalDate::year());
        $this->assertSame($expected, $reference);
    }

    public function test_le_compte_client_de_demonstration_voit_son_projet(): void
    {
        $this->seed(DatabaseSeeder::class);
        $this->postJson('/api/v1/auth/login', ['email' => 'client@exemple.mg', 'password' => 'demo1234'])->assertOk();
        $token = $this->postJson('/api/v1/auth/login', ['email' => 'client@exemple.mg', 'password' => 'demo1234'])->json('data.token');

        $this->withToken($token)->getJson('/api/v1/projects')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.reference', 'P-2026-003');
    }
}
