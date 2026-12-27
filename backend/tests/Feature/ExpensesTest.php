<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\AuditEvent;
use App\Models\Client;
use App\Models\Expense;
use App\Models\Project;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

/**
 * Dépenses réelles et suivi : droits, validation, suppression logique, projet archivé, et suivi budget / engagé / dépensé
 * calculé par le serveur (devis accepté de référence). Données fictives.
 */
final class ExpensesTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    private Project $project;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2026-12-09 09:00:00');
        $this->project = Project::factory()->create(['reference' => 'P-2026-900']);
    }

    // ------------------------------------------------------------------ Aides

    /** @param array<string, mixed> $o */
    private function input(array $o = []): array
    {
        return array_merge(['label' => 'Ciment, 50 sacs', 'category' => 'materiaux', 'amount' => 600_000, 'date' => '2026-12-05', 'state' => 'depense'], $o);
    }

    private function url(?Project $project = null): string
    {
        return '/api/v1/projects/'.($project ?? $this->project)->id.'/expenses';
    }

    /** @param array<string, mixed> $o */
    private function add(array $o = [], ?Project $project = null): array
    {
        $this->actingAsRole(Role::Comptable);

        return $this->postJson($this->url($project), $this->input($o))->assertCreated()->json('data');
    }

    /** Devis accepté d'un projet : lots « Gros œuvre » (matériaux 1 000 000 + main-d'œuvre 400 000) et « Finitions » (matériaux 600 000). Frais 10 %. */
    private function acceptedEstimate(Project $project, string $number = 'D-2026-901'): void
    {
        $now = now();
        $estimateId = (string) Str::uuid();
        $versionId = (string) Str::uuid();
        DB::table('estimates')->insert(['id' => $estimateId, 'project_id' => $project->id, 'number' => $number, 'title' => 'Maison', 'is_demo' => false, 'created_by_name' => 'x', 'created_at' => $now, 'updated_at' => $now]);
        DB::table('estimate_versions')->insert(['id' => $versionId, 'estimate_id' => $estimateId, 'number' => 1, 'status' => 'accepte', 'overhead_pct' => 10, 'created_by_name' => 'x', 'created_at' => $now, 'updated_at' => $now]);
        foreach ([['Gros œuvre', [['materiaux', 1_000_000], ['main_oeuvre', 400_000]]], ['Finitions', [['materiaux', 600_000]]]] as $i => [$name, $lines]) {
            $sectionId = (string) Str::uuid();
            DB::table('estimate_sections')->insert(['id' => $sectionId, 'estimate_version_id' => $versionId, 'name' => $name, 'position' => $i + 1, 'created_at' => $now, 'updated_at' => $now]);
            foreach ($lines as $j => [$category, $price]) {
                DB::table('estimate_lines')->insert([
                    'id' => (string) Str::uuid(), 'estimate_section_id' => $sectionId, 'position' => $j + 1, 'designation' => 'Forfait', 'unit' => 'forfait',
                    'quantity' => 1, 'unit_price' => $price, 'category' => $category, 'source' => 'manual', 'created_at' => $now, 'updated_at' => $now,
                ]);
            }
        }
    }

    // ---------------------------------------------------------------- Droits

    public function test_un_visiteur_non_connecte_est_refuse(): void
    {
        $this->getJson('/api/v1/expenses')->assertStatus(401);
        $this->postJson($this->url(), $this->input())->assertStatus(401);
    }

    public function test_seuls_les_profils_autorises_saisissent_une_depense(): void
    {
        foreach ([Role::Admin, Role::Responsable, Role::Comptable] as $role) {
            $this->actingAsRole($role);
            $this->postJson($this->url(), $this->input())->assertCreated();
        }
        foreach ([Role::Metreur, Role::Commercial, Role::Magasinier, Role::Client] as $role) {
            $this->actingAsRole($role);
            $this->postJson($this->url(), $this->input())->assertStatus(403);
            $this->getJson($this->url())->assertStatus(403);
            $this->getJson('/api/v1/expenses')->assertStatus(403);
            $this->getJson('/api/v1/projects/'.$this->project->id.'/tracking')->assertStatus(403);
        }
        $this->assertSame(3, Expense::query()->count());
    }

    // --------------------------------------------------------------- Saisie

    public function test_creation_et_forme_de_la_reponse(): void
    {
        $this->actingAsRole(Role::Comptable);
        $created = $this->postJson($this->url(), $this->input(['lot' => ' Gros œuvre ', 'supplier' => 'Quincaillerie démo', 'reference' => 'FA-1', 'note' => '', 'label' => '  Ciment  ']))
            ->assertCreated()->json('data');

        $this->assertSame($this->project->id, $created['projectId']);
        $this->assertSame('Ciment', $created['label']);
        $this->assertSame('Gros œuvre', $created['lot']);
        $this->assertSame(600_000, $created['amount']);
        $this->assertSame('2026-12-05', $created['date']);
        $this->assertSame('depense', $created['state']);
        $this->assertSame('Quincaillerie démo', $created['supplier']);
        $this->assertSame('2026-12-09', $created['recordedAt']);
        $this->assertFalse($created['isDemo']);
        $this->assertArrayNotHasKey('note', $created);
        $this->assertTrue(AuditEvent::query()->where('action', 'depense.creee')->exists());
    }

    public function test_validation_de_la_saisie(): void
    {
        $this->actingAsRole(Role::Comptable);
        $bad = [
            'label' => ['', 'x'],
            'category' => ['autre', ''],
            'amount' => [0, -5, 1000.5, 'abc'],
            'date' => ['09/12/2026', ''],
            'state' => ['paye', ''],
        ];
        foreach ($bad as $field => $values) {
            foreach ($values as $value) {
                $this->postJson($this->url(), $this->input([$field => $value]))->assertStatus(422)->assertJsonValidationErrors($field);
            }
        }
        $this->assertSame(0, Expense::query()->count());
    }

    public function test_le_projet_vient_de_l_adresse_et_doit_etre_actif(): void
    {
        $this->actingAsRole(Role::Comptable);
        $other = Project::factory()->create();
        $created = $this->postJson($this->url(), $this->input(['projectId' => $other->id]))->assertCreated()->json('data');
        $this->assertSame($this->project->id, $created['projectId']);

        $archived = Project::factory()->create(['status' => 'archive']);
        $this->postJson($this->url($archived), $this->input())->assertStatus(422)->assertJsonValidationErrors('projectId');
        $this->postJson('/api/v1/projects/pas-un-uuid/expenses', $this->input())->assertStatus(404);
        $this->postJson('/api/v1/projects/'.fake()->uuid().'/expenses', $this->input())->assertStatus(404);
    }

    public function test_modification_remplace_les_champs_et_change_l_auteur(): void
    {
        $created = $this->add(['lot' => 'Gros œuvre', 'supplier' => 'A', 'reference' => 'R1', 'note' => 'N']);
        $this->actingAsRole(Role::Responsable);

        // Marquer une commande comme payée : l'état passe à « dépensé », les champs omis sont effacés.
        $updated = $this->putJson('/api/v1/expenses/'.$created['id'], $this->input(['state' => 'engage', 'amount' => 650_000]))->assertOk()->json('data');
        $this->assertSame('engage', $updated['state']);
        $this->assertSame(650_000, $updated['amount']);
        $this->assertArrayNotHasKey('lot', $updated);
        $this->assertArrayNotHasKey('supplier', $updated);
        $this->assertArrayNotHasKey('note', $updated);
        $this->assertNotSame($created['recordedBy'], $updated['recordedBy']);
        $this->assertSame($this->project->id, $updated['projectId']);
        $this->assertTrue(AuditEvent::query()->where('action', 'depense.modifiee')->exists());

        $this->putJson('/api/v1/expenses/'.$created['id'], $this->input(['amount' => 0]))->assertStatus(422)->assertJsonValidationErrors('amount');
        $this->putJson('/api/v1/expenses/'.fake()->uuid(), $this->input())->assertStatus(404);
        $this->putJson('/api/v1/expenses/pas-un-uuid', $this->input())->assertStatus(404);
    }

    public function test_un_projet_archive_n_accepte_plus_de_modification(): void
    {
        $created = $this->add();
        $this->project->forceFill(['status' => 'archive'])->save();

        $this->actingAsRole(Role::Comptable);
        $this->putJson('/api/v1/expenses/'.$created['id'], $this->input())->assertStatus(422);
        $this->deleteJson('/api/v1/expenses/'.$created['id'])->assertStatus(422);
        $this->assertSame(600_000, Expense::query()->firstOrFail()->amount);
    }

    public function test_retrait_logique(): void
    {
        $created = $this->add();
        $this->actingAsRole(Role::Responsable);
        $this->deleteJson('/api/v1/expenses/'.$created['id'])->assertNoContent();

        $this->assertSame(0, Expense::query()->count());
        $this->assertSame(1, Expense::withTrashed()->count());
        $this->getJson($this->url())->assertOk()->assertJsonCount(0, 'data');
        $this->getJson('/api/v1/expenses')->assertOk()->assertJsonCount(0, 'data');
        $this->deleteJson('/api/v1/expenses/'.$created['id'])->assertStatus(404);
        $this->assertTrue(AuditEvent::query()->where('action', 'depense.supprimee')->exists());

        $this->actingAsRole(Role::Metreur);
        $other = $this->add();
        $this->actingAsRole(Role::Commercial);
        $this->deleteJson('/api/v1/expenses/'.$other['id'])->assertStatus(403);
    }

    // ------------------------------------------------------------ Lecture

    public function test_listes_triees_par_date_decroissante(): void
    {
        $a = $this->add(['date' => '2026-11-01', 'label' => 'Ancienne']);
        $b = $this->add(['date' => '2026-12-01', 'label' => 'Récente']);
        $otherProject = Project::factory()->create();
        $c = $this->add(['date' => '2026-11-20', 'label' => 'Autre projet'], $otherProject);

        $this->actingAsRole(Role::Responsable);
        $this->assertSame([$b['id'], $a['id']], array_column($this->getJson($this->url())->assertOk()->json('data'), 'id'));
        $this->assertSame([$b['id'], $c['id'], $a['id']], array_column($this->getJson('/api/v1/expenses')->assertOk()->json('data'), 'id'));
    }

    // -------------------------------------------------------------- Suivi

    public function test_suivi_sans_devis_accepte(): void
    {
        $this->add(['amount' => 500_000, 'category' => 'transport']);
        $this->actingAsRole(Role::Comptable);

        $data = $this->getJson('/api/v1/projects/'.$this->project->id.'/tracking')->assertOk()->json('data');
        $this->assertNull($data['source']);
        $this->assertNull($data['project']);
        $this->assertSame('hors_budget', $data['byCategory'][0]['state']);
        $this->assertSame(500_000, $data['byCategory'][0]['spent']);
        $this->assertSame('Hors lot', $data['byLot'][0]['key']);
        $this->assertSame(0, $data['margins']['revenue']);
        $this->assertSame(-500_000, $data['margins']['actualMargin']);
    }

    public function test_suivi_budget_engage_depense_par_projet_categorie_et_lot(): void
    {
        $this->acceptedEstimate($this->project);
        // Budget : coût direct 2 000 000 (matériaux 1 600 000, main-d'œuvre 400 000), frais 10 % → revenu 2 200 000.
        $this->add(['amount' => 900_000, 'state' => 'depense', 'lot' => 'Gros œuvre']);
        $this->add(['amount' => 300_000, 'state' => 'engage', 'lot' => 'Gros œuvre', 'label' => 'Commande']);
        $this->add(['amount' => 500_000, 'state' => 'depense', 'category' => 'main_oeuvre', 'lot' => 'Gros œuvre', 'label' => 'Maçons']);
        $this->add(['amount' => 100_000, 'state' => 'depense', 'category' => 'transport', 'label' => 'Livraison']);
        $this->actingAsRole(Role::Responsable);

        $data = $this->getJson('/api/v1/projects/'.$this->project->id.'/tracking')->assertOk()->json('data');

        $this->assertSame('D-2026-901', $data['source']['estimateNumber']);
        $this->assertSame(1, $data['source']['versionNumber']);
        // Projet : budget 2 000 000, dépensé 1 500 000, engagé 300 000 : 90 % utilisé → « proche ».
        $this->assertEquals(['key' => 'projet', 'budget' => 2_000_000, 'engaged' => 300_000, 'spent' => 1_500_000, 'remaining' => 200_000, 'usedPct' => 90.0, 'state' => 'proche'], $data['project']);
        $byCategory = collect($data['byCategory'])->keyBy('key');
        $this->assertEquals(['budget' => 1_600_000, 'engaged' => 300_000, 'spent' => 900_000, 'remaining' => 400_000, 'usedPct' => 75.0, 'state' => 'ok'], collect($byCategory['materiaux'])->except('key')->all());
        $this->assertSame('depasse', $byCategory['main_oeuvre']['state']);
        $this->assertSame(-100_000, $byCategory['main_oeuvre']['remaining']);
        $this->assertSame('hors_budget', $byCategory['transport']['state']);
        $this->assertArrayNotHasKey('materiel', $byCategory->all());
        $lots = collect($data['byLot'])->keyBy('key');
        $this->assertSame(['Gros œuvre', 'Finitions', 'Hors lot'], array_column($data['byLot'], 'key'));
        $this->assertSame([1_400_000, 300_000, 1_400_000, -300_000, 'depasse'], [$lots['Gros œuvre']['budget'], $lots['Gros œuvre']['engaged'], $lots['Gros œuvre']['spent'], $lots['Gros œuvre']['remaining'], $lots['Gros œuvre']['state']]);
        $this->assertSame([600_000, 0, 'ok'], [$lots['Finitions']['budget'], $lots['Finitions']['spent'], $lots['Finitions']['state']]);
        $this->assertSame([0, 100_000, 'hors_budget'], [$lots['Hors lot']['budget'], $lots['Hors lot']['spent'], $lots['Hors lot']['state']]);
        // Marges : revenu 2 200 000 ; prévu 200 000 ; réel 2 200 000 − 1 500 000 ; prévision − engagé.
        $this->assertSame(2_200_000, $data['margins']['revenue']);
        $this->assertSame(200_000, $data['margins']['plannedMargin']);
        $this->assertSame(700_000, $data['margins']['actualMargin']);
        $this->assertSame(400_000, $data['margins']['forecastMargin']);
    }

    public function test_le_devis_de_reference_est_le_plus_recent_accepte(): void
    {
        $this->acceptedEstimate($this->project, 'D-2026-901');
        $this->acceptedEstimate($this->project, 'D-2026-902');
        $this->actingAsRole(Role::Comptable);

        $this->getJson('/api/v1/projects/'.$this->project->id.'/tracking')->assertOk()->assertJsonPath('data.source.estimateNumber', 'D-2026-902');
    }

    public function test_le_seeder_de_demonstration_et_le_suivi_du_devis_de_reference(): void
    {
        $this->seed([
            \Database\Seeders\DemoClientsSeeder::class,
            \Database\Seeders\DemoProjectsSeeder::class,
            \Database\Seeders\DemoEstimatesSeeder::class,
            \Database\Seeders\DemoExpensesSeeder::class,
        ]);
        $this->actingAsRole(Role::Comptable);
        $projectId = 'd3a20000-0000-4000-8000-000000000003';

        $rows = $this->getJson('/api/v1/projects/'.$projectId.'/expenses')->assertOk()->assertJsonCount(5, 'data')->json('data');
        $this->assertSame('2026-11-19', $rows[0]['date']);
        $this->assertSame('d3b30000-0000-4000-8000-000000000004', $rows[0]['id']);

        $tracking = $this->getJson('/api/v1/projects/'.$projectId.'/tracking')->assertOk()->json('data');
        $this->assertSame('D-2026-003', $tracking['source']['estimateNumber']);
        // Budget : coût direct 8 930 000 ; dépensé 5 300 000 ; engagé 1 900 000.
        $this->assertSame(8_930_000, $tracking['project']['budget']);
        $this->assertSame(5_300_000, $tracking['project']['spent']);
        $this->assertSame(1_900_000, $tracking['project']['engaged']);
        $this->assertSame(1_730_000, $tracking['project']['remaining']);

        // Relançable : mêmes identifiants, même contenu ; un retrait logique est restauré.
        Expense::query()->whereKey('d3b30000-0000-4000-8000-000000000001')->delete();
        $this->seed(\Database\Seeders\DemoExpensesSeeder::class);
        $this->assertSame(5, Expense::query()->count());
    }

    public function test_le_compte_client_est_exclu(): void
    {
        $client = Client::factory()->create();
        $own = Project::factory()->forClient($client)->create();
        $this->add([], $own);

        $this->actingAsRole(Role::Client, $client->id);
        $this->getJson($this->url($own))->assertStatus(403);
        $this->getJson('/api/v1/projects/'.$own->id.'/tracking')->assertStatus(403);
    }
}
