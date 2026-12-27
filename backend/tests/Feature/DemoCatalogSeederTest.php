<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Material;
use App\Models\MaterialPrice;
use App\Models\Supplier;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

/**
 * Les identifiants de démonstration doivent rester identiques à ceux du frontend
 * (src/services/suppliers.ts et catalog.ts), sinon les ouvrages et le métré simulés perdent leurs liens.
 */
final class DemoCatalogSeederTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    public function test_les_donnees_de_demonstration_ont_les_identifiants_du_frontend(): void
    {
        $this->seed(DatabaseSeeder::class);

        $this->assertSame(5, Supplier::query()->count());
        $this->assertSame(8, Material::query()->count());
        $this->assertSame(13, MaterialPrice::query()->count());

        $cement = Material::query()->findOrFail('d3a60000-0000-4000-8000-000000000001');
        $this->assertSame('MAT-001', $cement->reference);
        $this->assertSame('sac', $cement->purchase_unit->value);
        $this->assertSame([['from' => 'sac', 'to' => 'kg', 'factor' => 50]], $cement->conversions);
        $this->assertTrue($cement->is_demo);

        $this->assertSame('Quincaillerie démo A', Supplier::query()->findOrFail('d3a50000-0000-4000-8000-000000000001')->name);
    }

    public function test_le_materiau_sans_prix_est_volontaire(): void
    {
        $this->seed(DatabaseSeeder::class);

        $this->assertSame(0, MaterialPrice::query()->where('material_id', 'd3a60000-0000-4000-8000-000000000008')->count());
        // Trois prix de Quincaillerie démo A (30 000, 31 000, 32 000) et un prix concurrent de la B (31 500).
        $this->assertSame(4, MaterialPrice::query()->where('material_id', 'd3a60000-0000-4000-8000-000000000001')->count());
    }

    public function test_les_prix_gardent_le_nom_du_fournisseur_de_la_saisie(): void
    {
        $this->seed(DatabaseSeeder::class);

        $price = MaterialPrice::query()->where('material_id', 'd3a60000-0000-4000-8000-000000000001')->orderByDesc('effective_date')->firstOrFail();
        $this->assertSame(32000, $price->price);
        $this->assertSame('Quincaillerie démo A', $price->supplier_name);
        $this->assertSame('d3a50000-0000-4000-8000-000000000001', $price->supplier_id);
    }

    public function test_le_seeder_peut_etre_relance_sans_doublon(): void
    {
        $this->seed(DatabaseSeeder::class);
        $this->seed(DatabaseSeeder::class);

        $this->assertSame(5, Supplier::query()->count());
        $this->assertSame(8, Material::query()->count());
        $this->assertSame(13, MaterialPrice::query()->count());
    }

    public function test_le_compteur_de_references_repart_apres_les_materiaux_de_demonstration(): void
    {
        $this->seed(DatabaseSeeder::class);
        $this->actingAsRole(\App\Enums\Role::Responsable);

        $this->postJson('/api/v1/materials', [
            'name' => 'Après la démo', 'category' => 'Autre', 'purchaseUnit' => 'u', 'useUnit' => 'u', 'conversions' => [],
        ])->assertCreated()->assertJsonPath('data.reference', 'MAT-009');
    }

    public function test_la_liste_du_catalogue_montre_les_huit_materiaux_avec_leur_historique(): void
    {
        $this->seed(DatabaseSeeder::class);
        $this->actingAsRole(\App\Enums\Role::Comptable);

        $rows = $this->getJson('/api/v1/materials')->assertOk()->assertJsonCount(8, 'data')->json('data');
        $byName = collect($rows)->keyBy('material.name');

        $this->assertCount(4, $byName['Ciment CPJ 42,5']['prices']);
        $this->assertCount(0, $byName['Peinture acrylique']['prices']);
    }
}