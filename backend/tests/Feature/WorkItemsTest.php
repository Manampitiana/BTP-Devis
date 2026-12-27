<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\Material;
use App\Models\RecipeComponent;
use App\Models\WorkCategory;
use App\Models\WorkItem;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

final class WorkItemsTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    /**
     * @param  array<string, mixed>  $override
     * @return array<string, mixed>
     */
    private function payload(WorkCategory $category, array $override = []): array
    {
        return array_merge([
            'code' => 'GO-01',
            'name' => 'Mortier',
            'categoryId' => $category->id,
            'unit' => 'm3',
            'measureMethod' => 'Volume mis en œuvre, calculé à partir des dimensions validées.',
            'structural' => true,
            'description' => null,
        ], $override);
    }

    private function createRecipeComponent(
        WorkItem $item,
        Material $material,
        float $quantity = 1,
        float $loss = 0,
        int $position = 1
    ): RecipeComponent {
        return RecipeComponent::unguarded(fn(): RecipeComponent => RecipeComponent::query()->create([
            'work_item_id' => $item->id,
            'position' => $position,
            'material_id' => $material->id,
            'quantity_per_unit' => $quantity,
            'loss_pct' => $loss,
            'technical_ref' => null,
        ]));
    }

    // ---------------------------------------------------------------- Droits

    public function test_un_visiteur_non_connecte_est_refuse(): void
    {
        $this->getJson('/api/v1/work-items')->assertStatus(401);
        $this->postJson('/api/v1/work-items', [])->assertStatus(401);
    }

    public function test_tous_les_profils_du_catalogue_consultent_sauf_le_client(): void
    {
        $item = WorkItem::factory()->create();

        foreach ([Role::Admin, Role::Responsable, Role::Metreur, Role::Commercial, Role::Comptable, Role::Magasinier] as $role) {
            $this->actingAsRole($role);
            $this->getJson('/api/v1/work-items')->assertOk()->assertJsonCount(1, 'data');
            $this->getJson("/api/v1/work-items/{$item->id}")->assertOk();
        }
        $this->actingAsRole(Role::Client);
        $this->getJson('/api/v1/work-items')->assertStatus(403);
        $this->getJson("/api/v1/work-items/{$item->id}")->assertStatus(403);
    }

    public function test_seuls_admin_et_responsable_creent_un_ouvrage(): void
    {
        $category = WorkCategory::factory()->create();

        foreach ([Role::Admin, Role::Responsable] as $i => $role) {
            $this->actingAsRole($role);
            $this->postJson('/api/v1/work-items', $this->payload($category, ['code' => "OU-0{$i}"]))->assertCreated();
        }
        foreach ([Role::Magasinier, Role::Metreur, Role::Commercial, Role::Comptable, Role::Client] as $role) {
            $this->actingAsRole($role);
            $this->postJson('/api/v1/work-items', $this->payload($category, ['code' => 'XX-99']))->assertStatus(403);
        }
        $this->assertSame(2, WorkItem::query()->count());
    }

    public function test_le_refus_precede_la_validation(): void
    {
        $this->actingAsRole(Role::Magasinier);

        $this->postJson('/api/v1/work-items', [])->assertStatus(403);
    }

    // -------------------------------------------------------------- Création

    public function test_creation_forme_de_la_reponse_et_code_en_majuscules(): void
    {
        $this->actingAsRole(Role::Responsable);
        $category = WorkCategory::factory()->create();

        $this->postJson('/api/v1/work-items', $this->payload($category, ['code' => ' go-01 ']))
            ->assertCreated()
            ->assertJsonPath('data.code', 'GO-01')
            ->assertJsonPath('data.name', 'Mortier')
            ->assertJsonPath('data.categoryId', $category->id)
            ->assertJsonPath('data.unit', 'm3')
            ->assertJsonPath('data.structural', true)
            ->assertJsonPath('data.components', [])
            ->assertJsonPath('data.recipeStatus', 'brouillon')
            ->assertJsonPath('data.active', true)
            ->assertJsonPath('data.isDemo', false)
            ->assertJsonMissingPath('data.description')
            ->assertJsonMissingPath('data.validatedBy')
            ->assertJsonMissingPath('data.validatedAt');
        $this->assertDatabaseHas('audit_events', ['action' => 'ouvrage.cree', 'target' => 'GO-01']);
    }

    public function test_une_requete_ne_peut_forcer_ni_statut_ni_validation_ni_actif_ni_demo(): void
    {
        $this->actingAsRole(Role::Responsable);
        $category = WorkCategory::factory()->create();

        $response = $this->postJson('/api/v1/work-items', $this->payload($category, [
            'recipeStatus' => 'validee',
            'validatedBy' => 'Moi',
            'validatedAt' => '2020-01-01',
            'active' => false,
            'isDemo' => true,
            'id' => 'force-id',
            'components' => [['materialId' => 'x']],
        ]))->assertCreated();

        $response->assertJsonPath('data.recipeStatus', 'brouillon')
            ->assertJsonPath('data.active', true)
            ->assertJsonPath('data.isDemo', false)
            ->assertJsonPath('data.components', [])
            ->assertJsonMissingPath('data.validatedBy');
        $this->assertNotSame('force-id', $response->json('data.id'));
    }

    public function test_validation_des_champs(): void
    {
        $this->actingAsRole(Role::Responsable);
        $category = WorkCategory::factory()->create();

        $this->postJson('/api/v1/work-items', $this->payload($category, [
            'code' => 'A',
            'name' => 'AB',
            'unit' => 'inconnue',
            'measureMethod' => 'Court',
            'structural' => 'oui',
        ]))->assertStatus(422)->assertJsonValidationErrors(['code', 'name', 'unit', 'measureMethod', 'structural']);
        $this->postJson('/api/v1/work-items', $this->payload($category, ['code' => 'ABCDEFGHIJKLM']))->assertStatus(422)->assertJsonValidationErrors(['code']);
        $this->postJson('/api/v1/work-items', ['code' => 'ZZ-01'])->assertStatus(422)->assertJsonValidationErrors(['name', 'categoryId', 'unit', 'measureMethod', 'structural']);
    }

    public function test_toutes_les_unites_d_ouvrage_sont_acceptees(): void
    {
        $this->actingAsRole(Role::Responsable);
        $category = WorkCategory::factory()->create();

        foreach (['m', 'm2', 'm3', 'kg', 't', 'u', 'sac', 'L', 'h', 'j', 'forfait'] as $i => $unit) {
            $this->postJson('/api/v1/work-items', $this->payload($category, ['code' => "U-{$i}", 'unit' => $unit]))->assertCreated()->assertJsonPath('data.unit', $unit);
        }
    }

    public function test_le_code_est_unique_sans_tenir_compte_de_la_casse(): void
    {
        $this->actingAsRole(Role::Responsable);
        $category = WorkCategory::factory()->create();
        $this->postJson('/api/v1/work-items', $this->payload($category))->assertCreated();

        $this->postJson('/api/v1/work-items', $this->payload($category, ['code' => 'go-01']))
            ->assertStatus(422)->assertJsonValidationErrors(['code'])->assertJsonPath('message', 'Ce code est déjà utilisé par un autre ouvrage.');
    }

    public function test_le_lot_doit_exister_et_etre_actif_sauf_si_l_ouvrage_y_est_deja(): void
    {
        $this->actingAsRole(Role::Responsable);
        $active = WorkCategory::factory()->create();
        $inactive = WorkCategory::factory()->create(['active' => false]);

        $this->postJson('/api/v1/work-items', $this->payload($active, ['categoryId' => '00000000-0000-4000-8000-000000000000']))->assertStatus(422)->assertJsonValidationErrors(['categoryId']);
        $this->postJson('/api/v1/work-items', $this->payload($active, ['categoryId' => 'pas-un-uuid']))->assertStatus(422)->assertJsonValidationErrors(['categoryId']);
        $this->postJson('/api/v1/work-items', $this->payload($inactive))->assertStatus(422)->assertJsonValidationErrors(['categoryId']);

        // Un ouvrage déjà rangé dans un lot qu'on désactive ensuite reste modifiable, mais ne peut pas y être déplacé.
        $item = WorkItem::factory()->create(['category_id' => $inactive->id]);
        $this->putJson("/api/v1/work-items/{$item->id}", $this->payload($inactive, ['code' => $item->code, 'name' => 'Renommé']))->assertOk();
        $other = WorkItem::factory()->create(['category_id' => $active->id]);
        $this->putJson("/api/v1/work-items/{$other->id}", $this->payload($inactive, ['code' => $other->code]))->assertStatus(422)->assertJsonValidationErrors(['categoryId']);
    }

    // ---------------------------------------------------------- Modification

    public function test_modification_par_le_responsable_et_le_magasinier_pas_par_les_autres(): void
    {
        $category = WorkCategory::factory()->create();
        $item = WorkItem::factory()->create(['category_id' => $category->id]);

        foreach ([Role::Responsable, Role::Magasinier] as $role) {
            $this->actingAsRole($role);
            $this->putJson("/api/v1/work-items/{$item->id}", $this->payload($category, ['code' => $item->code, 'name' => 'Renommé par ' . $role->value]))
                ->assertOk()->assertJsonPath('data.name', 'Renommé par ' . $role->value);
        }
        foreach ([Role::Metreur, Role::Commercial, Role::Comptable, Role::Client] as $role) {
            $this->actingAsRole($role);
            $this->putJson("/api/v1/work-items/{$item->id}", $this->payload($category, ['code' => $item->code, 'name' => 'Piraté']))->assertStatus(403);
        }
        $this->assertSame('Renommé par magasinier', $item->refresh()->name);
        $this->assertDatabaseHas('audit_events', ['action' => 'ouvrage.modifie']);
    }

    public function test_un_ouvrage_peut_garder_son_code_mais_pas_prendre_celui_d_un_autre(): void
    {
        $this->actingAsRole(Role::Responsable);
        $category = WorkCategory::factory()->create();
        $one = WorkItem::factory()->create(['category_id' => $category->id, 'code' => 'AA-01']);
        WorkItem::factory()->create(['category_id' => $category->id, 'code' => 'BB-01']);

        $this->putJson("/api/v1/work-items/{$one->id}", $this->payload($category, ['code' => 'aa-01']))->assertOk()->assertJsonPath('data.code', 'AA-01');
        $this->putJson("/api/v1/work-items/{$one->id}", $this->payload($category, ['code' => 'bb-01']))->assertStatus(422)->assertJsonValidationErrors(['code']);
    }

    public function test_la_modification_ne_change_ni_la_recette_ni_le_statut_ni_l_activation(): void
    {
        $this->actingAsRole(Role::Responsable);
        $category = WorkCategory::factory()->create();
        $item = WorkItem::factory()->create(['category_id' => $category->id, 'unit' => 'm3', 'recipe_status' => 'validee', 'validated_by_name' => 'Hery', 'validated_at' => now(), 'active' => false]);
        $this->createRecipeComponent($item, Material::factory()->create());

        $this->putJson("/api/v1/work-items/{$item->id}", $this->payload($category, [
            'code' => $item->code,
            'unit' => 'm3',
            'recipeStatus' => 'brouillon',
            'active' => true,
            'components' => [],
        ]))
            ->assertOk()
            ->assertJsonPath('data.recipeStatus', 'validee')
            ->assertJsonPath('data.validatedBy', 'Hery')
            ->assertJsonPath('data.active', false)
            ->assertJsonCount(1, 'data.components');
    }

    public function test_changer_l_unite_d_un_ouvrage_qui_a_une_recette_la_remet_en_brouillon(): void
    {
        $this->actingAsRole(Role::Responsable);
        $category = WorkCategory::factory()->create();
        $item = WorkItem::factory()->create(['category_id' => $category->id, 'code' => 'GO-07', 'unit' => 'm3', 'recipe_status' => 'validee', 'validated_by_name' => 'Hery', 'validated_at' => now()]);
        $this->createRecipeComponent($item, Material::factory()->create());

        $this->putJson("/api/v1/work-items/{$item->id}", $this->payload($category, ['code' => 'GO-07', 'unit' => 'm2']))
            ->assertOk()
            ->assertJsonPath('data.unit', 'm2')
            ->assertJsonPath('data.recipeStatus', 'brouillon')
            ->assertJsonMissingPath('data.validatedBy')
            ->assertJsonMissingPath('data.validatedAt')
            ->assertJsonCount(1, 'data.components');
        $this->assertDatabaseHas('audit_events', ['action' => 'recette.statut', 'target' => 'GO-07']);
    }

    public function test_changer_l_unite_d_un_ouvrage_sans_recette_ne_change_pas_le_statut(): void
    {
        $this->actingAsRole(Role::Responsable);
        $category = WorkCategory::factory()->create();
        $item = WorkItem::factory()->create(['category_id' => $category->id, 'unit' => 'm3', 'recipe_status' => 'a_verifier']);

        $this->putJson("/api/v1/work-items/{$item->id}", $this->payload($category, ['code' => $item->code, 'unit' => 'm2']))
            ->assertOk()->assertJsonPath('data.recipeStatus', 'a_verifier');
        $this->assertDatabaseMissing('audit_events', ['action' => 'recette.statut']);
    }

    // ----------------------------------------------------------- Duplication

    public function test_dupliquer_copie_l_ouvrage_et_sa_recette_en_brouillon(): void
    {
        $category = WorkCategory::factory()->create();
        $item = WorkItem::factory()->create([
            'category_id' => $category->id,
            'code' => 'GO-01',
            'name' => 'Mortier',
            'unit' => 'm3',
            'structural' => true,
            'description' => 'Une description',
            'recipe_status' => 'validee',
            'validated_by_name' => 'Hery',
            'validated_at' => now(),
            'is_demo' => true,
        ]);
        $first = $this->createRecipeComponent($item, Material::factory()->create(), 250, 0, 1);
        $this->createRecipeComponent($item, Material::factory()->create(), 1, 5, 2);

        $this->actingAsRole(Role::Responsable);
        $response = $this->postJson("/api/v1/work-items/{$item->id}/duplicate")
            ->assertCreated()
            ->assertJsonPath('data.code', 'GO-01-2')
            ->assertJsonPath('data.name', 'Mortier')
            ->assertJsonPath('data.unit', 'm3')
            ->assertJsonPath('data.structural', true)
            ->assertJsonPath('data.description', 'Une description')
            ->assertJsonPath('data.recipeStatus', 'brouillon')
            ->assertJsonPath('data.isDemo', false)
            ->assertJsonPath('data.active', true)
            ->assertJsonMissingPath('data.validatedBy')
            ->assertJsonCount(2, 'data.components')
            ->assertJsonPath('data.components.0.quantityPerUnit', 250)
            ->assertJsonPath('data.components.1.lossPct', 5);

        $this->assertNotSame($first->id, $response->json('data.components.0.id'));
        $this->assertNotSame($item->id, $response->json('data.id'));
        // L'original n'a pas bougé.
        $this->assertSame('validee', $item->refresh()->recipe_status->value);
        $this->assertDatabaseHas('audit_events', ['action' => 'ouvrage.duplique']);
    }

    public function test_les_copies_successives_prennent_des_codes_libres_sans_depasser_douze_caracteres(): void
    {
        $this->actingAsRole(Role::Responsable);
        $item = WorkItem::factory()->create(['code' => 'GO-01']);

        $this->postJson("/api/v1/work-items/{$item->id}/duplicate")->assertCreated()->assertJsonPath('data.code', 'GO-01-2');
        $this->postJson("/api/v1/work-items/{$item->id}/duplicate")->assertCreated()->assertJsonPath('data.code', 'GO-01-3');

        $long = WorkItem::factory()->create(['code' => 'ABCDEFGHIJKL']);
        $code = $this->postJson("/api/v1/work-items/{$long->id}/duplicate")->assertCreated()->json('data.code');
        $this->assertSame('ABCDEFGHIJ-2', $code);
        $this->assertSame(12, strlen($code));
    }

    public function test_dupliquer_demande_le_droit_de_creer(): void
    {
        $item = WorkItem::factory()->create();

        foreach ([Role::Magasinier, Role::Metreur, Role::Commercial, Role::Comptable, Role::Client] as $role) {
            $this->actingAsRole($role);
            $this->postJson("/api/v1/work-items/{$item->id}/duplicate")->assertStatus(403);
        }
        $this->assertSame(1, WorkItem::query()->count());
    }

    // ---------------------------------------------------------- Activation

    public function test_desactivation_reactivation_et_filtres_de_la_liste(): void
    {
        $item = WorkItem::factory()->create();

        $this->actingAsRole(Role::Magasinier);
        $this->patchJson("/api/v1/work-items/{$item->id}/active", ['active' => false])->assertOk()->assertJsonPath('data.active', false);
        $this->getJson('/api/v1/work-items')->assertJsonCount(0, 'data');
        $this->getJson('/api/v1/work-items?includeInactive=true')->assertJsonCount(1, 'data');
        $this->getJson("/api/v1/work-items/{$item->id}")->assertOk()->assertJsonPath('data.active', false);

        $this->patchJson("/api/v1/work-items/{$item->id}/active", ['active' => true])->assertOk();
        $this->assertDatabaseHas('audit_events', ['action' => 'ouvrage.desactive']);
        $this->assertDatabaseHas('audit_events', ['action' => 'ouvrage.active']);
    }

    public function test_l_activation_demande_le_droit_de_modifier_et_un_booleen(): void
    {
        $item = WorkItem::factory()->create();

        foreach ([Role::Metreur, Role::Commercial, Role::Comptable, Role::Client] as $role) {
            $this->actingAsRole($role);
            $this->patchJson("/api/v1/work-items/{$item->id}/active", ['active' => false])->assertStatus(403);
        }
        $this->assertTrue($item->refresh()->active);

        $this->actingAsRole(Role::Responsable);
        $this->patchJson("/api/v1/work-items/{$item->id}/active", [])->assertStatus(422)->assertJsonValidationErrors(['active']);
    }

    // ----------------------------------------------------------------- Liste

    public function test_recherche_filtre_par_lot_et_tri_par_code(): void
    {
        $this->actingAsRole(Role::Commercial);
        $maconnerie = WorkCategory::factory()->create();
        $finition = WorkCategory::factory()->create();
        WorkItem::factory()->create(['category_id' => $maconnerie->id, 'code' => 'GO-02', 'name' => 'Élévation de murs']);
        WorkItem::factory()->create(['category_id' => $maconnerie->id, 'code' => 'GO-01', 'name' => 'Mortier']);
        WorkItem::factory()->create(['category_id' => $finition->id, 'code' => 'PP-01', 'name' => 'Peinture acrylique']);

        $this->assertSame(['GO-01', 'GO-02', 'PP-01'], $this->getJson('/api/v1/work-items')->json('data.*.code'));
        $this->getJson("/api/v1/work-items?categoryId={$maconnerie->id}")->assertJsonCount(2, 'data');
        $this->getJson('/api/v1/work-items?search=elevation')->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/work-items?search=PEINTURE')->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/work-items?search=pp-01')->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/work-items?search=%25')->assertJsonCount(0, 'data');
        // Un lot mal formé est ignoré, jamais une erreur SQL.
        $this->getJson('/api/v1/work-items?categoryId=pas-un-uuid')->assertOk()->assertJsonCount(3, 'data');
    }

    public function test_la_liste_et_la_fiche_portent_la_recette_dans_l_ordre(): void
    {
        $this->actingAsRole(Role::Comptable);
        $item = WorkItem::factory()->create();
        $cement = Material::factory()->create();
        $sand = Material::factory()->create();
        $this->createRecipeComponent($item, $sand, 1, 0, 2);
        RecipeComponent::unguarded(fn() => RecipeComponent::query()->create([
            'work_item_id' => $item->id,
            'position' => 1,
            'material_id' => $cement->id,
            'quantity_per_unit' => 250,
            'loss_pct' => 7.5,
            'technical_ref' => 'Dosage fictif',
        ]));

        $this->getJson("/api/v1/work-items/{$item->id}")
            ->assertOk()
            ->assertJsonPath('data.components.0.materialId', $cement->id)
            ->assertJsonPath('data.components.0.quantityPerUnit', 250)
            ->assertJsonPath('data.components.0.lossPct', 7.5)
            ->assertJsonPath('data.components.0.technicalRef', 'Dosage fictif')
            ->assertJsonPath('data.components.1.materialId', $sand->id)
            // Un champ vide est absent (comme « technicalRef?: string » côté frontend), un 0 reste présent.
            ->assertJsonMissingPath('data.components.1.technicalRef')
            ->assertJsonPath('data.components.1.lossPct', 0);

        $this->getJson('/api/v1/work-items')->assertJsonPath('data.0.components.0.materialId', $cement->id);
    }

    public function test_identifiant_inconnu_ou_mal_forme_donne_404_et_aucune_suppression(): void
    {
        $this->actingAsRole(Role::Admin);
        $category = WorkCategory::factory()->create();
        $item = WorkItem::factory()->create();

        $this->getJson('/api/v1/work-items/00000000-0000-4000-8000-000000000000')->assertStatus(404);
        $this->getJson('/api/v1/work-items/pas-un-uuid')->assertStatus(404);
        $this->putJson('/api/v1/work-items/pas-un-uuid', $this->payload($category))->assertStatus(404);
        $this->patchJson('/api/v1/work-items/pas-un-uuid/active', ['active' => false])->assertStatus(404);
        $this->postJson('/api/v1/work-items/pas-un-uuid/duplicate')->assertStatus(404);
        $this->putJson('/api/v1/work-items/pas-un-uuid/recipe', ['components' => []])->assertStatus(404);
        $this->patchJson('/api/v1/work-items/pas-un-uuid/recipe-status', ['status' => 'a_verifier'])->assertStatus(404);

        $this->deleteJson("/api/v1/work-items/{$item->id}")->assertStatus(405);
        $this->assertFalse($item->delete());
    }
}
