<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\LaborRate;
use App\Models\RecipeComponent;
use App\Models\WorkCategory;
use App\Models\WorkItem;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

/**
 * Les identifiants de démonstration doivent rester identiques à ceux du frontend
 * (src/services/works.ts et labor.ts), sinon le métré et les devis simulés perdent leurs liens.
 */
final class DemoWorksSeederTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    public function test_les_donnees_de_demonstration_ont_les_identifiants_du_frontend(): void
    {
        $this->seed(DatabaseSeeder::class);

        $this->assertSame(12, WorkCategory::query()->count());
        $this->assertSame(13, WorkItem::query()->count());
        $this->assertSame(5, RecipeComponent::query()->count());
        $this->assertSame(5, LaborRate::query()->count());

        $category = WorkCategory::query()->findOrFail('d3a80000-0000-4000-8000-000000000004');
        $this->assertSame('GO', $category->code);
        $this->assertSame(4, $category->position);

        $item = WorkItem::query()->findOrFail('d3a90000-0000-4000-8000-000000000002');
        $this->assertSame('GO-01', $item->code);
        $this->assertSame('d3a80000-0000-4000-8000-000000000004', $item->category_id);
        $this->assertTrue($item->structural);
        $this->assertTrue($item->is_demo);

        $this->assertSame('Maçon', LaborRate::query()->findOrFail('d3ab0000-0000-4000-8000-000000000001')->name);
    }

    public function test_les_recettes_citent_les_materiaux_de_demonstration(): void
    {
        $this->seed(DatabaseSeeder::class);

        $mortar = WorkItem::query()->with('components')->findOrFail('d3a90000-0000-4000-8000-000000000002');
        $this->assertSame(
            ['d3a60000-0000-4000-8000-000000000001', 'd3a60000-0000-4000-8000-000000000002'],
            $mortar->components->pluck('material_id')->all(),
        );
        $this->assertSame([250.0, 1.0], $mortar->components->pluck('quantity_per_unit')->all());
    }

    public function test_les_statuts_de_recette_de_la_demonstration(): void
    {
        $this->seed(DatabaseSeeder::class);

        $statuses = WorkItem::query()->orderBy('code')->pluck('recipe_status', 'code')->map(fn ($s) => $s instanceof \BackedEnum ? $s->value : $s)->all();
        $this->assertSame(
            [
                'CT-10' => 'brouillon', 'GO-01' => 'brouillon', 'GO-10' => 'brouillon', 'GO-11' => 'brouillon', 'GO-12' => 'brouillon',
                'ME-10' => 'brouillon', 'ME-11' => 'brouillon', 'PP-01' => 'validee', 'PR-01' => 'brouillon',
                'RV-01' => 'a_verifier', 'RV-10' => 'brouillon', 'RV-11' => 'brouillon', 'RV-12' => 'brouillon',
            ],
            $statuses,
        );

        $validated = WorkItem::query()->where('code', 'PP-01')->firstOrFail();
        $this->assertSame('Hery R. (démo)', $validated->validated_by_name);
        $this->assertSame('2026-10-01', $validated->validated_at?->toDateString());
    }

    public function test_le_seeder_peut_etre_relance_sans_doublon(): void
    {
        $this->seed(DatabaseSeeder::class);
        $this->seed(DatabaseSeeder::class);

        $this->assertSame(12, WorkCategory::query()->count());
        $this->assertSame(13, WorkItem::query()->count());
        $this->assertSame(5, RecipeComponent::query()->count());
        $this->assertSame(5, LaborRate::query()->count());
    }

    public function test_le_compteur_de_position_des_lots_repart_apres_ceux_de_demonstration(): void
    {
        $this->seed(DatabaseSeeder::class);
        $this->actingAsRole(Role::Responsable);

        $this->postJson('/api/v1/work-categories', ['code' => 'ZZ', 'name' => 'Après la démo', 'phase' => 'finition'])
            ->assertCreated()->assertJsonPath('data.order', 13);
    }

    public function test_l_api_renvoie_les_ouvrages_avec_leur_recette(): void
    {
        $this->seed(DatabaseSeeder::class);
        $this->actingAsRole(Role::Comptable);

        $items = collect($this->getJson('/api/v1/work-items')->assertOk()->assertJsonCount(13, 'data')->json('data'))->keyBy('code');

        $this->assertCount(2, $items['GO-01']['components']);
        $this->assertCount(0, $items['PR-01']['components']);
        $this->assertCount(0, $items['GO-10']['components']);
        $this->assertSame('m3', $items['GO-10']['unit']);
        $this->assertSame('validee', $items['PP-01']['recipeStatus']);
        $this->assertSame('Hery R. (démo)', $items['PP-01']['validatedBy']);
        $this->getJson('/api/v1/work-categories')->assertOk()->assertJsonCount(12, 'data');
        $this->getJson('/api/v1/labor-rates')->assertOk()->assertJsonCount(5, 'data');
    }
}
