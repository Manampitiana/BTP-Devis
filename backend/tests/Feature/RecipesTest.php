<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\AuditEvent;
use App\Models\Material;
use App\Models\RecipeComponent;
use App\Models\WorkItem;
use App\Support\LocalDate;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

/**
 * Recettes : enregistrement d'un bloc, validation humaine, et règles qui protègent le sens des quantités.
 * Aucun dosage n'est imposé par le serveur : les valeurs ci-dessous sont fictives.
 */
final class RecipesTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    /**
     * @param  array<string, mixed>  $override
     * @return array<string, mixed>
     */
    private function line(Material $material, array $override = []): array
    {
        return array_merge(['materialId' => $material->id, 'quantityPerUnit' => 2, 'lossPct' => 5, 'technicalRef' => null], $override);
    }

    private function url(WorkItem $item): string
    {
        return "/api/v1/work-items/{$item->id}/recipe";
    }

    private function createRecipeComponent(
        WorkItem $item,
        Material $material,
        int $position = 1
    ): RecipeComponent {
        return RecipeComponent::unguarded(fn(): RecipeComponent => RecipeComponent::query()->create([
            'work_item_id' => $item->id,
            'position' => $position,
            'material_id' => $material->id,
            'quantity_per_unit' => 1,
            'loss_pct' => 0,
            'technical_ref' => null,
        ]));
    }

    // -------------------------------------------------------- Enregistrement

    public function test_la_recette_demande_le_droit_de_modifier_le_catalogue(): void
    {
        $item = WorkItem::factory()->create();
        $material = Material::factory()->create();

        foreach ([Role::Metreur, Role::Commercial, Role::Comptable, Role::Client] as $role) {
            $this->actingAsRole($role);
            $this->putJson($this->url($item), ['components' => [$this->line($material)]])->assertStatus(403);
        }
        $this->assertSame(0, RecipeComponent::query()->count());

        foreach ([Role::Admin, Role::Responsable, Role::Magasinier] as $role) {
            $this->actingAsRole($role);
            $this->putJson($this->url($item), ['components' => [$this->line($material)]])->assertOk();
        }
    }

    public function test_le_refus_precede_la_validation(): void
    {
        $item = WorkItem::factory()->create();
        $this->actingAsRole(Role::Metreur);

        $this->putJson($this->url($item), [])->assertStatus(403);
    }

    public function test_enregistrement_de_la_recette_dans_l_ordre_saisi_avec_de_nouveaux_identifiants(): void
    {
        $this->actingAsRole(Role::Responsable);
        $item = WorkItem::factory()->create(['code' => 'GO-01']);
        $cement = Material::factory()->create();
        $sand = Material::factory()->create();

        $response = $this->putJson($this->url($item), ['components' => [
            $this->line($cement, ['id' => 'id-du-client', 'quantityPerUnit' => 250, 'lossPct' => 0, 'technicalRef' => 'Dosage fictif']),
            $this->line($sand, ['quantityPerUnit' => 1, 'lossPct' => 7.5]),
        ]])
            ->assertOk()
            ->assertJsonCount(2, 'data.components')
            ->assertJsonPath('data.components.0.materialId', $cement->id)
            ->assertJsonPath('data.components.0.quantityPerUnit', 250)
            ->assertJsonPath('data.components.0.lossPct', 0)
            ->assertJsonPath('data.components.0.technicalRef', 'Dosage fictif')
            ->assertJsonPath('data.components.1.materialId', $sand->id)
            ->assertJsonPath('data.components.1.lossPct', 7.5)
            ->assertJsonPath('data.recipeStatus', 'brouillon');

        $this->assertNotSame('id-du-client', $response->json('data.components.0.id'));
        $this->assertDatabaseHas('audit_events', ['action' => 'recette.modifiee', 'target' => 'GO-01']);
    }

    public function test_un_nouvel_enregistrement_remplace_les_composants(): void
    {
        $this->actingAsRole(Role::Responsable);
        $item = WorkItem::factory()->create();
        $a = Material::factory()->create();
        $b = Material::factory()->create();

        $this->putJson($this->url($item), ['components' => [$this->line($a), $this->line($b)]])->assertOk()->assertJsonCount(2, 'data.components');
        $this->putJson($this->url($item), ['components' => [$this->line($b, ['quantityPerUnit' => 9])]])
            ->assertOk()->assertJsonCount(1, 'data.components')->assertJsonPath('data.components.0.quantityPerUnit', 9);

        $this->assertSame(1, RecipeComponent::query()->where('work_item_id', $item->id)->count());
        // Une liste vide vide la recette (par exemple pour la reprendre à zéro).
        $this->putJson($this->url($item), ['components' => []])->assertOk()->assertJsonPath('data.components', []);
    }

    public function test_les_recettes_des_autres_ouvrages_ne_sont_pas_touchees(): void
    {
        $this->actingAsRole(Role::Responsable);
        $one = WorkItem::factory()->create();
        $two = WorkItem::factory()->create();
        $material = Material::factory()->create();
        $this->createRecipeComponent($two, $material);

        $this->putJson($this->url($one), ['components' => [$this->line($material)]])->assertOk();

        $this->assertSame(1, RecipeComponent::query()->where('work_item_id', $two->id)->count());
        $this->assertSame(1, RecipeComponent::query()->where('work_item_id', $one->id)->count());
    }

    public function test_quantites_arrondies_a_trois_decimales_et_pertes_a_deux(): void
    {
        $this->actingAsRole(Role::Responsable);
        $item = WorkItem::factory()->create();
        $material = Material::factory()->create();

        $this->putJson($this->url($item), ['components' => [$this->line($material, ['quantityPerUnit' => 1.23456, 'lossPct' => 7.777])]])
            ->assertOk()
            ->assertJsonPath('data.components.0.quantityPerUnit', 1.235)
            ->assertJsonPath('data.components.0.lossPct', 7.78);
    }

    public function test_validation_des_composants(): void
    {
        $this->actingAsRole(Role::Responsable);
        $item = WorkItem::factory()->create();
        $material = Material::factory()->create();

        foreach ([0, -1, 'abc', 1000001] as $bad) {
            $this->putJson($this->url($item), ['components' => [$this->line($material, ['quantityPerUnit' => $bad])]])
                ->assertStatus(422)->assertJsonValidationErrors(['components.0.quantityPerUnit']);
        }
        foreach ([-1, 101, 'abc'] as $bad) {
            $this->putJson($this->url($item), ['components' => [$this->line($material, ['lossPct' => $bad])]])
                ->assertStatus(422)->assertJsonValidationErrors(['components.0.lossPct']);
        }
        foreach ([0, 100] as $edge) {
            $this->putJson($this->url($item), ['components' => [$this->line($material, ['lossPct' => $edge])]])->assertOk();
        }
        $this->putJson($this->url($item), ['components' => [['materialId' => $material->id]]])
            ->assertStatus(422)->assertJsonValidationErrors(['components.0.quantityPerUnit', 'components.0.lossPct']);
        $this->putJson($this->url($item), [])->assertStatus(422)->assertJsonValidationErrors(['components']);
    }

    public function test_le_materiau_doit_exister_et_n_apparait_qu_une_fois(): void
    {
        $this->actingAsRole(Role::Responsable);
        $item = WorkItem::factory()->create();
        $material = Material::factory()->create();

        $this->putJson($this->url($item), ['components' => [$this->line($material, ['materialId' => '00000000-0000-4000-8000-000000000000'])]])
            ->assertStatus(422)->assertJsonValidationErrors(['components.0.materialId']);
        $this->putJson($this->url($item), ['components' => [$this->line($material, ['materialId' => 'pas-un-uuid'])]])
            ->assertStatus(422)->assertJsonValidationErrors(['components.0.materialId']);
        $this->putJson($this->url($item), ['components' => [$this->line($material), $this->line($material, ['quantityPerUnit' => 3])]])
            ->assertStatus(422)->assertJsonValidationErrors(['components.1.materialId']);
        $this->assertSame(0, RecipeComponent::query()->count());
    }

    public function test_une_erreur_de_validation_ne_change_pas_la_recette_existante(): void
    {
        $this->actingAsRole(Role::Responsable);
        $item = WorkItem::factory()->create(['recipe_status' => 'validee', 'validated_by_name' => 'Hery', 'validated_at' => now()]);
        $material = Material::factory()->create();
        $this->createRecipeComponent($item, $material);

        $this->putJson($this->url($item), ['components' => [$this->line($material, ['quantityPerUnit' => 0])]])->assertStatus(422);

        $this->assertSame('validee', $item->refresh()->recipe_status->value);
        $this->assertSame(1, RecipeComponent::query()->where('work_item_id', $item->id)->count());
    }

    public function test_modifier_la_recette_annule_la_validation(): void
    {
        $this->actingAsRole(Role::Responsable);
        $item = WorkItem::factory()->create(['recipe_status' => 'validee', 'validated_by_name' => 'Hery', 'validated_at' => now()]);
        $material = Material::factory()->create();
        $this->createRecipeComponent($item, $material);

        $this->putJson($this->url($item), ['components' => [$this->line($material, ['quantityPerUnit' => 3])]])
            ->assertOk()
            ->assertJsonPath('data.recipeStatus', 'brouillon')
            ->assertJsonMissingPath('data.validatedBy')
            ->assertJsonMissingPath('data.validatedAt');
        $this->assertDatabaseHas('work_items', ['id' => $item->id, 'validated_by_name' => null, 'validated_at' => null, 'validated_by' => null]);
    }

    public function test_aucun_secret_n_est_journalise(): void
    {
        $this->actingAsRole(Role::Responsable);
        $item = WorkItem::factory()->create();
        $material = Material::factory()->create();

        $this->putJson($this->url($item), ['components' => [$this->line($material, ['technicalRef' => 'note-confidentielle'])]])->assertOk();

        foreach (AuditEvent::all() as $event) {
            $this->assertStringNotContainsString('note-confidentielle', $event->label . $event->target);
        }
    }

    // ----------------------------------------------------- Validation humaine

    public function test_seul_l_admin_valide_une_recette_selon_la_matrice_des_droits(): void
    {
        $item = WorkItem::factory()->create(['code' => 'GO-01']);
        $this->createRecipeComponent($item, Material::factory()->create());

        foreach ([Role::Responsable, Role::Magasinier, Role::Metreur, Role::Commercial, Role::Comptable] as $role) {
            $this->actingAsRole($role);
            $this->patchJson("/api/v1/work-items/{$item->id}/recipe-status", ['status' => 'validee'])->assertStatus(403);
        }
        $this->assertSame('brouillon', $item->refresh()->recipe_status->value);

        $admin = $this->actingAsRole(Role::Admin);
        $this->patchJson("/api/v1/work-items/{$item->id}/recipe-status", ['status' => 'validee'])
            ->assertOk()
            ->assertJsonPath('data.recipeStatus', 'validee')
            ->assertJsonPath('data.validatedBy', $admin->name)
            ->assertJsonPath('data.validatedAt', LocalDate::today());

        $this->assertDatabaseHas('work_items', ['id' => $item->id, 'validated_by' => $admin->id]);
        $this->assertDatabaseHas('audit_events', ['action' => 'recette.statut', 'target' => 'GO-01']);
    }

    public function test_une_recette_vide_ne_peut_pas_etre_validee(): void
    {
        $this->actingAsRole(Role::Admin);
        $item = WorkItem::factory()->create();

        $this->patchJson("/api/v1/work-items/{$item->id}/recipe-status", ['status' => 'validee'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['status'])
            ->assertJsonPath('message', 'Une recette vide ne peut pas être validée.');
        $this->assertSame('brouillon', $item->refresh()->recipe_status->value);
    }

    public function test_le_responsable_prepare_la_recette_et_la_met_a_verifier(): void
    {
        $this->actingAsRole(Role::Responsable);
        $item = WorkItem::factory()->create();
        $this->createRecipeComponent($item, Material::factory()->create());

        $this->patchJson("/api/v1/work-items/{$item->id}/recipe-status", ['status' => 'a_verifier'])
            ->assertOk()->assertJsonPath('data.recipeStatus', 'a_verifier')->assertJsonMissingPath('data.validatedBy');
        $this->patchJson("/api/v1/work-items/{$item->id}/recipe-status", ['status' => 'brouillon'])
            ->assertOk()->assertJsonPath('data.recipeStatus', 'brouillon');
    }

    public function test_retirer_la_validation_a_la_main_est_aussi_une_decision(): void
    {
        $item = WorkItem::factory()->create(['recipe_status' => 'validee', 'validated_by_name' => 'Hery', 'validated_at' => now()]);
        $this->createRecipeComponent($item, Material::factory()->create());

        $this->actingAsRole(Role::Responsable);
        $this->patchJson("/api/v1/work-items/{$item->id}/recipe-status", ['status' => 'a_verifier'])->assertStatus(403);
        $this->patchJson("/api/v1/work-items/{$item->id}/recipe-status", ['status' => 'brouillon'])->assertStatus(403);
        $this->assertSame('validee', $item->refresh()->recipe_status->value);

        $this->actingAsRole(Role::Admin);
        $this->patchJson("/api/v1/work-items/{$item->id}/recipe-status", ['status' => 'a_verifier'])
            ->assertOk()
            ->assertJsonPath('data.recipeStatus', 'a_verifier')
            ->assertJsonMissingPath('data.validatedBy')
            ->assertJsonMissingPath('data.validatedAt');
    }

    public function test_un_statut_inchange_ne_journalise_rien_et_ne_demande_pas_de_nouveau_droit(): void
    {
        $this->actingAsRole(Role::Responsable);
        $item = WorkItem::factory()->create(['recipe_status' => 'a_verifier']);

        $this->patchJson("/api/v1/work-items/{$item->id}/recipe-status", ['status' => 'a_verifier'])->assertOk()->assertJsonPath('data.recipeStatus', 'a_verifier');
        $this->assertSame(0, AuditEvent::query()->where('action', 'recette.statut')->count());
    }

    public function test_statut_inconnu_ou_absent_refuse(): void
    {
        $this->actingAsRole(Role::Admin);
        $item = WorkItem::factory()->create();

        $this->patchJson("/api/v1/work-items/{$item->id}/recipe-status", ['status' => 'inconnu'])->assertStatus(422)->assertJsonValidationErrors(['status']);
        $this->patchJson("/api/v1/work-items/{$item->id}/recipe-status", [])->assertStatus(422)->assertJsonValidationErrors(['status']);
    }

    public function test_les_profils_sans_droit_de_modifier_ne_changent_pas_le_statut_de_travail(): void
    {
        $item = WorkItem::factory()->create();

        foreach ([Role::Metreur, Role::Commercial, Role::Comptable] as $role) {
            $this->actingAsRole($role);
            $this->patchJson("/api/v1/work-items/{$item->id}/recipe-status", ['status' => 'a_verifier'])->assertStatus(403);
        }
        // Le compte client n'a aucun accès au catalogue : refusé avant même de regarder le statut.
        $this->actingAsRole(Role::Client);
        $this->patchJson("/api/v1/work-items/{$item->id}/recipe-status", ['status' => 'brouillon'])->assertStatus(403);
        $this->assertSame('brouillon', $item->refresh()->recipe_status->value);
    }
}
