<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\AuditEvent;
use App\Models\LaborRate;
use App\Support\LocalDate;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

final class LaborRatesTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    /**
     * @param  array<string, mixed>  $override
     * @return array<string, mixed>
     */
    private function payload(array $override = []): array
    {
        return array_merge(['name' => 'Maçon', 'unit' => 'j', 'cost' => 18000, 'price' => 25000], $override);
    }

    public function test_un_visiteur_non_connecte_est_refuse(): void
    {
        $this->getJson('/api/v1/labor-rates')->assertStatus(401);
        $this->postJson('/api/v1/labor-rates', $this->payload())->assertStatus(401);
    }

    public function test_tous_les_profils_du_catalogue_consultent_sauf_le_client(): void
    {
        LaborRate::factory()->create();

        foreach ([Role::Admin, Role::Responsable, Role::Metreur, Role::Commercial, Role::Comptable, Role::Magasinier] as $role) {
            $this->actingAsRole($role);
            $this->getJson('/api/v1/labor-rates')->assertOk()->assertJsonCount(1, 'data');
        }
        $this->actingAsRole(Role::Client);
        $this->getJson('/api/v1/labor-rates')->assertStatus(403);
    }

    public function test_seuls_admin_et_responsable_creent_un_tarif(): void
    {
        foreach ([Role::Admin, Role::Responsable] as $role) {
            $this->actingAsRole($role);
            $this->postJson('/api/v1/labor-rates', $this->payload())->assertCreated();
        }
        foreach ([Role::Magasinier, Role::Metreur, Role::Commercial, Role::Comptable, Role::Client] as $role) {
            $this->actingAsRole($role);
            $this->postJson('/api/v1/labor-rates', $this->payload())->assertStatus(403);
        }
        $this->assertSame(2, LaborRate::query()->count());
    }

    public function test_le_refus_precede_la_validation(): void
    {
        $this->actingAsRole(Role::Metreur);

        $this->postJson('/api/v1/labor-rates', [])->assertStatus(403);
    }

    public function test_forme_de_la_reponse_montants_entiers_et_date_de_madagascar(): void
    {
        $this->actingAsRole(Role::Responsable);

        $this->postJson('/api/v1/labor-rates', $this->payload())
            ->assertCreated()
            ->assertJsonPath('data.name', 'Maçon')
            ->assertJsonPath('data.unit', 'j')
            ->assertJsonPath('data.cost', 18000)
            ->assertJsonPath('data.price', 25000)
            ->assertJsonPath('data.active', true)
            ->assertJsonPath('data.isDemo', false)
            ->assertJsonPath('data.updatedAt', LocalDate::today());
        $this->assertDatabaseHas('audit_events', ['action' => 'tarif.cree']);
    }

    public function test_le_cout_peut_etre_zero_mais_pas_le_prix_de_vente(): void
    {
        $this->actingAsRole(Role::Responsable);

        $this->postJson('/api/v1/labor-rates', $this->payload(['cost' => 0]))->assertCreated()->assertJsonPath('data.cost', 0);
        $this->postJson('/api/v1/labor-rates', $this->payload(['price' => 0]))->assertStatus(422)->assertJsonValidationErrors(['price']);
    }

    public function test_validation_des_champs_et_des_unites(): void
    {
        $this->actingAsRole(Role::Responsable);

        $this->postJson('/api/v1/labor-rates', $this->payload(['name' => 'A']))->assertStatus(422)->assertJsonValidationErrors(['name']);
        // Le kilogramme, le sac, la tonne... ne sont pas des unités de main-d'œuvre.
        foreach (['kg', 'sac', 't', 'L', 'inconnue'] as $unit) {
            $this->postJson('/api/v1/labor-rates', $this->payload(['unit' => $unit]))->assertStatus(422)->assertJsonValidationErrors(['unit']);
        }
        foreach (['h', 'j', 'm', 'm2', 'm3', 'u', 'forfait'] as $unit) {
            $this->postJson('/api/v1/labor-rates', $this->payload(['unit' => $unit]))->assertCreated();
        }
        foreach ([-1, 1.5, 'abc', 1000000000001] as $bad) {
            $this->postJson('/api/v1/labor-rates', $this->payload(['cost' => $bad]))->assertStatus(422)->assertJsonValidationErrors(['cost']);
            $this->postJson('/api/v1/labor-rates', $this->payload(['price' => $bad]))->assertStatus(422)->assertJsonValidationErrors(['price']);
        }
        $this->postJson('/api/v1/labor-rates', [])->assertStatus(422)->assertJsonValidationErrors(['name', 'unit', 'cost', 'price']);
    }

    public function test_une_requete_ne_peut_forcer_ni_actif_ni_demo_ni_identifiant_ni_date(): void
    {
        $this->actingAsRole(Role::Responsable);

        $response = $this->postJson('/api/v1/labor-rates', $this->payload(['active' => false, 'isDemo' => true, 'id' => 'force-id', 'updatedAt' => '2020-01-01']))->assertCreated();

        $response->assertJsonPath('data.active', true)->assertJsonPath('data.isDemo', false)->assertJsonPath('data.updatedAt', LocalDate::today());
        $this->assertNotSame('force-id', $response->json('data.id'));
    }

    public function test_modification_met_a_jour_la_date_mais_pas_l_activation(): void
    {
        $rate = LaborRate::factory()->create(['last_changed_at' => '2026-01-01 08:00:00']);

        $this->actingAsRole(Role::Magasinier);
        $this->patchJson("/api/v1/labor-rates/{$rate->id}/active", ['active' => false])->assertOk()->assertJsonPath('data.updatedAt', '2026-01-01');
        $this->patchJson("/api/v1/labor-rates/{$rate->id}/active", ['active' => true])->assertOk()->assertJsonPath('data.updatedAt', '2026-01-01');

        $this->putJson("/api/v1/labor-rates/{$rate->id}", $this->payload(['price' => 26000]))
            ->assertOk()->assertJsonPath('data.price', 26000)->assertJsonPath('data.updatedAt', LocalDate::today());
        $this->assertDatabaseHas('audit_events', ['action' => 'tarif.modifie']);
    }

    public function test_modification_par_le_magasinier_pas_par_les_autres(): void
    {
        $rate = LaborRate::factory()->create();

        foreach ([Role::Commercial, Role::Comptable, Role::Metreur, Role::Client] as $role) {
            $this->actingAsRole($role);
            $this->putJson("/api/v1/labor-rates/{$rate->id}", $this->payload())->assertStatus(403);
            $this->patchJson("/api/v1/labor-rates/{$rate->id}/active", ['active' => false])->assertStatus(403);
        }
        $this->actingAsRole(Role::Magasinier);
        $this->putJson("/api/v1/labor-rates/{$rate->id}", $this->payload(['name' => 'Renommé']))->assertOk();
    }

    public function test_la_liste_masque_les_tarifs_desactives_et_se_trie_par_nom(): void
    {
        $this->actingAsRole(Role::Commercial);
        LaborRate::factory()->create(['name' => 'Zinguerie']);
        LaborRate::factory()->create(['name' => 'Électricien']);
        LaborRate::factory()->create(['name' => 'Maçon']);
        LaborRate::factory()->create(['name' => 'Ancien tarif', 'active' => false]);

        $this->assertSame(['Électricien', 'Maçon', 'Zinguerie'], $this->getJson('/api/v1/labor-rates')->json('data.*.name'));
        $this->getJson('/api/v1/labor-rates?includeInactive=true')->assertJsonCount(4, 'data');
    }

    public function test_les_montants_ne_sont_pas_journalises(): void
    {
        $this->actingAsRole(Role::Responsable);

        $this->postJson('/api/v1/labor-rates', $this->payload(['cost' => 18123, 'price' => 25456]))->assertCreated();

        foreach (AuditEvent::all() as $event) {
            $this->assertStringNotContainsString('18123', $event->label.$event->target);
            $this->assertStringNotContainsString('25456', $event->label.$event->target);
        }
    }

    public function test_identifiant_inconnu_ou_mal_forme_donne_404_et_aucune_suppression(): void
    {
        $this->actingAsRole(Role::Admin);
        $rate = LaborRate::factory()->create();

        $this->putJson('/api/v1/labor-rates/00000000-0000-4000-8000-000000000000', $this->payload())->assertStatus(404);
        $this->putJson('/api/v1/labor-rates/pas-un-uuid', $this->payload())->assertStatus(404);
        $this->patchJson('/api/v1/labor-rates/pas-un-uuid/active', ['active' => false])->assertStatus(404);

        $this->deleteJson("/api/v1/labor-rates/{$rate->id}")->assertStatus(405);
        $this->assertFalse($rate->delete());
    }
}
