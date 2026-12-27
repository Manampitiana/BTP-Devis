<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\Supplier;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

final class SuppliersTest extends TestCase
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
            'name' => 'Quincaillerie démo A', 'contactName' => 'Rivo Andry', 'phone' => '+261 20 00 100 01',
            'email' => 'a@exemple.mg', 'address' => 'Lot 10, Analakely', 'region' => 'Antananarivo',
            'deliveryTerms' => 'Livraison sous 2 jours.', 'products' => 'Ciment, fer à béton.',
        ], $override);
    }

    public function test_un_visiteur_non_connecte_est_refuse(): void
    {
        $this->getJson('/api/v1/suppliers')->assertStatus(401);
        $this->postJson('/api/v1/suppliers', $this->payload())->assertStatus(401);
    }

    public function test_tous_les_profils_du_catalogue_consultent_sauf_le_client(): void
    {
        Supplier::factory()->create();

        foreach ([Role::Admin, Role::Responsable, Role::Metreur, Role::Commercial, Role::Comptable, Role::Magasinier] as $role) {
            $this->actingAsRole($role);
            $this->getJson('/api/v1/suppliers')->assertOk()->assertJsonCount(1, 'data');
        }
        $this->actingAsRole(Role::Client);
        $this->getJson('/api/v1/suppliers')->assertStatus(403);
    }

    public function test_seuls_admin_et_responsable_creent_un_fournisseur(): void
    {
        foreach ([Role::Admin, Role::Responsable] as $i => $role) {
            $this->actingAsRole($role);
            $this->postJson('/api/v1/suppliers', $this->payload(['name' => "Fournisseur {$i}"]))->assertCreated();
        }
        foreach ([Role::Magasinier, Role::Metreur, Role::Commercial, Role::Comptable, Role::Client] as $role) {
            $this->actingAsRole($role);
            $this->postJson('/api/v1/suppliers', $this->payload(['name' => 'Interdit']))->assertStatus(403);
        }
        $this->assertSame(2, Supplier::query()->count());
    }

    public function test_le_refus_precede_la_validation(): void
    {
        $this->actingAsRole(Role::Metreur);

        $this->postJson('/api/v1/suppliers', [])->assertStatus(403);
    }

    public function test_le_nom_est_unique_sans_tenir_compte_de_la_casse_ni_des_accents(): void
    {
        $this->actingAsRole(Role::Responsable);
        $this->postJson('/api/v1/suppliers', $this->payload())->assertCreated();

        $this->postJson('/api/v1/suppliers', $this->payload(['name' => 'QUINCAILLERIE DEMO a']))
            ->assertStatus(422)
            ->assertJsonValidationErrors(['name'])
            ->assertJsonPath('message', 'Un fournisseur porte déjà ce nom.');
    }

    public function test_un_fournisseur_peut_garder_son_nom_mais_pas_prendre_celui_d_un_autre(): void
    {
        $this->actingAsRole(Role::Responsable);
        $one = Supplier::factory()->create(['name' => 'Alpha']);
        Supplier::factory()->create(['name' => 'Beta']);

        $this->putJson("/api/v1/suppliers/{$one->id}", $this->payload(['name' => 'Alpha', 'region' => 'Antsirabe']))
            ->assertOk()->assertJsonPath('data.region', 'Antsirabe');
        $this->putJson("/api/v1/suppliers/{$one->id}", $this->payload(['name' => 'beta']))
            ->assertStatus(422)->assertJsonValidationErrors(['name']);
    }

    public function test_validation_des_champs(): void
    {
        $this->actingAsRole(Role::Responsable);

        $this->postJson('/api/v1/suppliers', $this->payload(['name' => 'A', 'email' => 'pas-un-email']))
            ->assertStatus(422)->assertJsonValidationErrors(['name', 'email']);
        $this->postJson('/api/v1/suppliers', ['name' => ''])->assertStatus(422)->assertJsonValidationErrors(['name']);
    }

    public function test_seul_le_nom_est_obligatoire_et_les_champs_vides_sont_absents(): void
    {
        $this->actingAsRole(Role::Responsable);

        $this->postJson('/api/v1/suppliers', ['name' => 'Minimal'])
            ->assertCreated()
            ->assertJsonPath('data.active', true)
            ->assertJsonPath('data.isDemo', false)
            ->assertJsonMissingPath('data.contactName')
            ->assertJsonMissingPath('data.phone')
            ->assertJsonMissingPath('data.email')
            ->assertJsonMissingPath('data.region')
            ->assertJsonMissingPath('data.deliveryTerms');
    }

    public function test_une_requete_ne_peut_forcer_ni_actif_ni_demo_ni_identifiant(): void
    {
        $this->actingAsRole(Role::Responsable);

        $response = $this->postJson('/api/v1/suppliers', $this->payload(['active' => false, 'isDemo' => true, 'id' => 'force-id']))->assertCreated();

        $response->assertJsonPath('data.active', true)->assertJsonPath('data.isDemo', false);
        $this->assertNotSame('force-id', $response->json('data.id'));
    }

    public function test_le_magasinier_modifie_mais_ne_cree_pas_le_commercial_ne_modifie_pas(): void
    {
        $supplier = Supplier::factory()->create();

        $this->actingAsRole(Role::Magasinier);
        $this->putJson("/api/v1/suppliers/{$supplier->id}", $this->payload(['name' => 'Renommé']))->assertOk()->assertJsonPath('data.name', 'Renommé');

        foreach ([Role::Commercial, Role::Comptable, Role::Metreur] as $role) {
            $this->actingAsRole($role);
            $this->putJson("/api/v1/suppliers/{$supplier->id}", $this->payload(['name' => 'Piraté']))->assertStatus(403);
        }
        $this->assertSame('Renommé', $supplier->refresh()->name);
        $this->assertDatabaseHas('audit_events', ['action' => 'fournisseur.modifie']);
    }

    public function test_desactivation_et_reactivation(): void
    {
        $supplier = Supplier::factory()->create(['name' => 'Carrière']);

        $this->actingAsRole(Role::Magasinier);
        $this->patchJson("/api/v1/suppliers/{$supplier->id}/active", ['active' => false])->assertOk()->assertJsonPath('data.active', false);
        $this->getJson('/api/v1/suppliers')->assertJsonCount(0, 'data');
        $this->getJson('/api/v1/suppliers?includeInactive=true')->assertJsonCount(1, 'data');
        $this->getJson("/api/v1/suppliers/{$supplier->id}")->assertOk()->assertJsonPath('data.active', false);

        $this->patchJson("/api/v1/suppliers/{$supplier->id}/active", ['active' => true])->assertOk();
        $this->assertDatabaseHas('audit_events', ['action' => 'fournisseur.desactive']);
        $this->assertDatabaseHas('audit_events', ['action' => 'fournisseur.active']);
    }

    public function test_la_desactivation_demande_le_droit_de_modifier_et_un_booleen(): void
    {
        $supplier = Supplier::factory()->create();

        foreach ([Role::Metreur, Role::Commercial, Role::Comptable, Role::Client] as $role) {
            $this->actingAsRole($role);
            $this->patchJson("/api/v1/suppliers/{$supplier->id}/active", ['active' => false])->assertStatus(403);
        }
        $this->assertTrue($supplier->refresh()->active);

        $this->actingAsRole(Role::Responsable);
        $this->patchJson("/api/v1/suppliers/{$supplier->id}/active", [])->assertStatus(422)->assertJsonValidationErrors(['active']);
        $this->patchJson("/api/v1/suppliers/{$supplier->id}/active", ['active' => 'peut-etre'])->assertStatus(422);
    }

    public function test_liste_triee_par_nom_sans_tenir_compte_des_accents(): void
    {
        $this->actingAsRole(Role::Commercial);
        Supplier::factory()->create(['name' => 'Zéro']);
        Supplier::factory()->create(['name' => 'Éclair']);
        Supplier::factory()->create(['name' => 'Alpha']);

        $this->assertSame(['Alpha', 'Éclair', 'Zéro'], $this->getJson('/api/v1/suppliers')->json('data.*.name'));
    }

    public function test_identifiant_inconnu_ou_mal_forme_donne_404(): void
    {
        $this->actingAsRole(Role::Admin);

        $this->getJson('/api/v1/suppliers/00000000-0000-4000-8000-000000000000')->assertStatus(404);
        $this->getJson('/api/v1/suppliers/pas-un-uuid')->assertStatus(404);
        $this->putJson('/api/v1/suppliers/pas-un-uuid', $this->payload())->assertStatus(404);
        $this->patchJson('/api/v1/suppliers/pas-un-uuid/active', ['active' => false])->assertStatus(404);
    }

    public function test_il_n_existe_aucune_route_de_suppression_et_le_modele_refuse(): void
    {
        $this->actingAsRole(Role::Admin);
        $supplier = Supplier::factory()->create();

        $this->deleteJson("/api/v1/suppliers/{$supplier->id}")->assertStatus(405);
        $this->assertFalse($supplier->delete());
        $this->assertDatabaseHas('suppliers', ['id' => $supplier->id]);
    }
}
