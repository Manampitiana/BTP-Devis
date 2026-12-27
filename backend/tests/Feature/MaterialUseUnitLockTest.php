<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\Material;
use App\Models\RecipeComponent;
use App\Models\WorkItem;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

/**
 * Les recettes expriment leurs quantités dans l'unité d'USAGE du matériau : tant qu'un matériau est dans une
 * recette, cette unité ne peut plus changer (sinon toutes les quantités changeraient de sens).
 */
final class MaterialUseUnitLockTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    /**
     * @param  array<string, mixed>  $override
     * @return array<string, mixed>
     */
    private function payload(array $override = []): array
    {
        return array_merge([
            'name' => 'Sable', 'category' => 'Granulats', 'purchaseUnit' => 'm3', 'useUnit' => 'm3', 'conversions' => [],
        ], $override);
    }

    private function inRecipe(Material $material): void
    {
        $item = WorkItem::factory()->create();
        RecipeComponent::unguarded(fn () => RecipeComponent::query()->create([
            'work_item_id' => $item->id, 'position' => 1, 'material_id' => $material->id,
            'quantity_per_unit' => 1, 'loss_pct' => 0, 'technical_ref' => null,
        ]));
    }

    public function test_l_unite_d_usage_est_verrouillee_quand_le_materiau_est_dans_une_recette(): void
    {
        $this->actingAsRole(Role::Responsable);
        $material = Material::factory()->create(['purchase_unit' => 'm3', 'use_unit' => 'm3']);
        $this->inRecipe($material);

        $this->putJson("/api/v1/materials/{$material->id}", $this->payload(['useUnit' => 'L']))
            ->assertStatus(422)
            ->assertJsonValidationErrors(['useUnit']);
        $this->assertSame('m3', $material->refresh()->use_unit->value);
    }

    public function test_le_reste_du_materiau_reste_modifiable(): void
    {
        $this->actingAsRole(Role::Responsable);
        $material = Material::factory()->create(['purchase_unit' => 'sac', 'use_unit' => 'kg', 'conversions' => [['from' => 'sac', 'to' => 'kg', 'factor' => 50]]]);
        $this->inRecipe($material);

        // Même unité d'usage : le nom, la marque et le facteur de conversion se corrigent librement.
        $this->putJson("/api/v1/materials/{$material->id}", $this->payload([
            'name' => 'Ciment renommé', 'category' => 'Liants', 'brand' => 'Autre marque',
            'purchaseUnit' => 'sac', 'useUnit' => 'kg', 'conversions' => [['from' => 'sac', 'to' => 'kg', 'factor' => 25]],
        ]))->assertOk()->assertJsonPath('data.name', 'Ciment renommé')->assertJsonPath('data.conversions.0.factor', 25);
    }

    public function test_sans_recette_l_unite_d_usage_reste_libre(): void
    {
        $this->actingAsRole(Role::Responsable);
        $material = Material::factory()->create(['purchase_unit' => 'm3', 'use_unit' => 'm3']);

        $this->putJson("/api/v1/materials/{$material->id}", $this->payload(['useUnit' => 'L']))->assertOk()->assertJsonPath('data.useUnit', 'L');
    }
}
