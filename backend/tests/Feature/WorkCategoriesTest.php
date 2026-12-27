<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\WorkCategory;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

final class WorkCategoriesTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    /**
     * @param  array<string, mixed>  $override
     * @return array<string, mixed>
     */
    private function payload(array $override = []): array
    {
        return array_merge(['code' => 'GO', 'name' => 'Gros œuvre', 'phase' => 'gros_oeuvre'], $override);
    }

    public function test_un_visiteur_non_connecte_est_refuse(): void
    {
        $this->getJson('/api/v1/work-categories')->assertStatus(401);
        $this->postJson('/api/v1/work-categories', $this->payload())->assertStatus(401);
    }

    public function test_tous_les_profils_du_catalogue_consultent_sauf_le_client(): void
    {
        WorkCategory::factory()->create();

        foreach ([Role::Admin, Role::Responsable, Role::Metreur, Role::Commercial, Role::Comptable, Role::Magasinier] as $role) {
            $this->actingAsRole($role);
            $this->getJson('/api/v1/work-categories')->assertOk()->assertJsonCount(1, 'data');
        }
        $this->actingAsRole(Role::Client);
        $this->getJson('/api/v1/work-categories')->assertStatus(403);
    }

    public function test_seuls_admin_et_responsable_creent_un_lot(): void
    {
        foreach ([Role::Admin, Role::Responsable] as $i => $role) {
            $this->actingAsRole($role);
            $this->postJson('/api/v1/work-categories', $this->payload(['code' => "L{$i}"]))->assertCreated();
        }
        foreach ([Role::Magasinier, Role::Metreur, Role::Commercial, Role::Comptable, Role::Client] as $role) {
            $this->actingAsRole($role);
            $this->postJson('/api/v1/work-categories', $this->payload(['code' => 'XX']))->assertStatus(403);
        }
        $this->assertSame(2, WorkCategory::query()->count());
    }

    public function test_le_refus_precede_la_validation(): void
    {
        $this->actingAsRole(Role::Metreur);

        $this->postJson('/api/v1/work-categories', [])->assertStatus(403);
    }

    public function test_le_code_est_enregistre_en_majuscules_et_la_forme_est_celle_du_frontend(): void
    {
        $this->actingAsRole(Role::Responsable);

        $this->postJson('/api/v1/work-categories', $this->payload(['code' => '  go  ']))
            ->assertCreated()
            ->assertJsonPath('data.code', 'GO')
            ->assertJsonPath('data.name', 'Gros œuvre')
            ->assertJsonPath('data.phase', 'gros_oeuvre')
            ->assertJsonPath('data.order', 1)
            ->assertJsonPath('data.active', true)
            ->assertJsonMissingPath('data.isDemo');
        $this->assertDatabaseHas('audit_events', ['action' => 'lot.cree', 'target' => 'GO']);
    }

    public function test_la_position_est_attribuee_par_le_serveur_dans_l_ordre(): void
    {
        $this->actingAsRole(Role::Responsable);

        $this->postJson('/api/v1/work-categories', $this->payload(['code' => 'AA']))->assertCreated()->assertJsonPath('data.order', 1);
        $this->postJson('/api/v1/work-categories', $this->payload(['code' => 'BB', 'order' => 99]))->assertCreated()->assertJsonPath('data.order', 2);
    }

    public function test_la_numerotation_reprend_apres_le_dernier_numero_connu_et_un_echec_ne_consomme_rien(): void
    {
        $this->actingAsRole(Role::Responsable);
        DB::table('counters')->insert(['name' => 'work_category_position', 'value' => 12]);

        $this->postJson('/api/v1/work-categories', $this->payload(['name' => 'A']))->assertStatus(422);
        $this->postJson('/api/v1/work-categories', $this->payload())->assertCreated()->assertJsonPath('data.order', 13);
    }

    public function test_le_code_est_unique_sans_tenir_compte_de_la_casse(): void
    {
        $this->actingAsRole(Role::Responsable);
        $this->postJson('/api/v1/work-categories', $this->payload())->assertCreated();

        $this->postJson('/api/v1/work-categories', $this->payload(['code' => 'go']))
            ->assertStatus(422)
            ->assertJsonValidationErrors(['code'])
            ->assertJsonPath('message', 'Ce code de lot existe déjà.');
    }

    public function test_un_lot_peut_garder_son_code_mais_pas_prendre_celui_d_un_autre(): void
    {
        $this->actingAsRole(Role::Responsable);
        $one = WorkCategory::factory()->create(['code' => 'AA']);
        WorkCategory::factory()->create(['code' => 'BB']);

        $this->putJson("/api/v1/work-categories/{$one->id}", $this->payload(['code' => 'aa', 'name' => 'Renommé']))
            ->assertOk()->assertJsonPath('data.name', 'Renommé')->assertJsonPath('data.code', 'AA');
        $this->putJson("/api/v1/work-categories/{$one->id}", $this->payload(['code' => 'bb']))
            ->assertStatus(422)->assertJsonValidationErrors(['code']);
    }

    public function test_validation_des_champs(): void
    {
        $this->actingAsRole(Role::Responsable);

        foreach (['A', 'ABCDEFG', ''] as $code) {
            $this->postJson('/api/v1/work-categories', $this->payload(['code' => $code]))->assertStatus(422)->assertJsonValidationErrors(['code']);
        }
        $this->postJson('/api/v1/work-categories', $this->payload(['name' => 'A', 'phase' => 'inconnue']))
            ->assertStatus(422)->assertJsonValidationErrors(['name', 'phase']);
        $this->postJson('/api/v1/work-categories', $this->payload(['code' => 'ABCDEF']))->assertCreated();
    }

    public function test_une_requete_ne_peut_forcer_ni_actif_ni_demo_ni_identifiant(): void
    {
        $this->actingAsRole(Role::Responsable);

        $response = $this->postJson('/api/v1/work-categories', $this->payload(['active' => false, 'isDemo' => true, 'id' => 'force-id']))->assertCreated();

        $response->assertJsonPath('data.active', true);
        $this->assertNotSame('force-id', $response->json('data.id'));
        $this->assertFalse(WorkCategory::query()->findOrFail($response->json('data.id'))->is_demo);
    }

    public function test_le_magasinier_modifie_mais_ne_cree_pas_le_commercial_ne_modifie_pas(): void
    {
        $category = WorkCategory::factory()->create(['code' => 'ZZ']);

        $this->actingAsRole(Role::Magasinier);
        $this->putJson("/api/v1/work-categories/{$category->id}", $this->payload(['code' => 'ZZ', 'name' => 'Renommé']))->assertOk();

        foreach ([Role::Commercial, Role::Comptable, Role::Metreur] as $role) {
            $this->actingAsRole($role);
            $this->putJson("/api/v1/work-categories/{$category->id}", $this->payload(['code' => 'ZZ', 'name' => 'Piraté']))->assertStatus(403);
        }
        $this->assertSame('Renommé', $category->refresh()->name);
        $this->assertDatabaseHas('audit_events', ['action' => 'lot.modifie']);
    }

    public function test_desactivation_reactivation_et_la_liste_garde_les_lots_desactives(): void
    {
        $category = WorkCategory::factory()->create();

        $this->actingAsRole(Role::Magasinier);
        $this->patchJson("/api/v1/work-categories/{$category->id}/active", ['active' => false])->assertOk()->assertJsonPath('data.active', false);
        $this->getJson('/api/v1/work-categories')->assertJsonCount(1, 'data')->assertJsonPath('data.0.active', false);

        $this->patchJson("/api/v1/work-categories/{$category->id}/active", ['active' => true])->assertOk()->assertJsonPath('data.active', true);
        $this->assertDatabaseHas('audit_events', ['action' => 'lot.desactive']);
        $this->assertDatabaseHas('audit_events', ['action' => 'lot.active']);
    }

    public function test_la_desactivation_demande_le_droit_de_modifier_et_un_booleen(): void
    {
        $category = WorkCategory::factory()->create();

        foreach ([Role::Metreur, Role::Commercial, Role::Comptable, Role::Client] as $role) {
            $this->actingAsRole($role);
            $this->patchJson("/api/v1/work-categories/{$category->id}/active", ['active' => false])->assertStatus(403);
        }
        $this->assertTrue($category->refresh()->active);

        $this->actingAsRole(Role::Responsable);
        $this->patchJson("/api/v1/work-categories/{$category->id}/active", [])->assertStatus(422)->assertJsonValidationErrors(['active']);
        $this->patchJson("/api/v1/work-categories/{$category->id}/active", ['active' => 'peut-etre'])->assertStatus(422);
    }

    public function test_la_liste_suit_l_ordre_des_positions(): void
    {
        $this->actingAsRole(Role::Commercial);
        WorkCategory::factory()->create(['code' => 'CC', 'position' => 3]);
        WorkCategory::factory()->create(['code' => 'AA', 'position' => 1]);
        WorkCategory::factory()->create(['code' => 'BB', 'position' => 2]);

        $this->assertSame(['AA', 'BB', 'CC'], $this->getJson('/api/v1/work-categories')->json('data.*.code'));
    }

    public function test_identifiant_inconnu_ou_mal_forme_donne_404(): void
    {
        $this->actingAsRole(Role::Admin);

        $this->putJson('/api/v1/work-categories/00000000-0000-4000-8000-000000000000', $this->payload())->assertStatus(404);
        $this->putJson('/api/v1/work-categories/pas-un-uuid', $this->payload())->assertStatus(404);
        $this->patchJson('/api/v1/work-categories/pas-un-uuid/active', ['active' => false])->assertStatus(404);
    }

    public function test_il_n_existe_aucune_route_de_suppression_et_le_modele_refuse(): void
    {
        $this->actingAsRole(Role::Admin);
        $category = WorkCategory::factory()->create();

        $this->deleteJson("/api/v1/work-categories/{$category->id}")->assertStatus(405);
        $this->assertFalse($category->delete());
        $this->assertDatabaseHas('work_categories', ['id' => $category->id]);
    }
}
