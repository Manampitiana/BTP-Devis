<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\Client;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

final class ClientsTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    /** @return array<string, mixed> */
    private function payload(array $override = []): array
    {
        return array_merge([
            'type' => 'particulier',
            'name' => 'Rakoto Andriamihaja',
            'phone' => '+261 34 00 123 45',
            'email' => 'rakoto@exemple.mg',
            'billingAddress' => 'Lot II M 45, Ivandry, Antananarivo',
        ], $override);
    }

    public function test_un_visiteur_non_connecte_est_refuse(): void
    {
        $this->getJson('/api/v1/clients')->assertStatus(401);
        $this->postJson('/api/v1/clients', $this->payload())->assertStatus(401);
    }

    public function test_le_responsable_cree_un_client_et_le_journal_le_note(): void
    {
        $user = $this->actingAsRole(Role::Responsable);

        $this->postJson('/api/v1/clients', $this->payload())
            ->assertCreated()
            ->assertJsonPath('data.name', 'Rakoto Andriamihaja')
            ->assertJsonPath('data.billingAddress', 'Lot II M 45, Ivandry, Antananarivo')
            ->assertJsonPath('data.archived', false)
            ->assertJsonMissingPath('data.contactName');

        $this->assertDatabaseHas('audit_events', ['action' => 'client.cree', 'user_id' => $user->id]);
    }

    public function test_les_profils_sans_droit_de_creation_sont_refuses(): void
    {
        foreach ([Role::Metreur, Role::Comptable, Role::Magasinier, Role::Client] as $role) {
            $this->actingAsRole($role);
            $this->postJson('/api/v1/clients', $this->payload())->assertStatus(403);
        }
        $this->assertDatabaseCount('clients', 0);
    }

    public function test_le_refus_precede_la_validation(): void
    {
        $this->actingAsRole(Role::Metreur);

        // Données invalides ET profil sans droit : on répond 403, pas 422.
        $this->postJson('/api/v1/clients', [])->assertStatus(403);
    }

    public function test_telephone_ou_email_obligatoire(): void
    {
        $this->actingAsRole(Role::Responsable);

        $this->postJson('/api/v1/clients', $this->payload(['phone' => null, 'email' => null]))
            ->assertStatus(422)
            ->assertJsonValidationErrors(['phone', 'email']);

        $this->postJson('/api/v1/clients', $this->payload(['phone' => null]))->assertCreated();
    }

    public function test_validation_des_champs(): void
    {
        $this->actingAsRole(Role::Responsable);

        $this->postJson('/api/v1/clients', $this->payload(['name' => 'A', 'email' => 'pas-un-email', 'type' => 'autre']))
            ->assertStatus(422)
            ->assertJsonValidationErrors(['name', 'email', 'type']);
    }

    public function test_un_particulier_n_a_ni_contact_ni_nif_ni_stat(): void
    {
        $this->actingAsRole(Role::Responsable);

        $this->postJson('/api/v1/clients', $this->payload(['contactName' => 'X', 'nif' => '123', 'stat' => '456']))
            ->assertCreated()
            ->assertJsonMissingPath('data.contactName')
            ->assertJsonMissingPath('data.nif');

        $this->postJson('/api/v1/clients', $this->payload(['type' => 'entreprise', 'name' => 'Société Test', 'contactName' => 'Hery', 'nif' => '123']))
            ->assertCreated()
            ->assertJsonPath('data.contactName', 'Hery')
            ->assertJsonPath('data.nif', '123');
    }

    public function test_une_requete_ne_peut_pas_forcer_archive_ou_demo(): void
    {
        $this->actingAsRole(Role::Responsable);

        $id = $this->postJson('/api/v1/clients', $this->payload(['archived' => true, 'isDemo' => true, 'id' => 'force-id']))
            ->assertCreated()
            ->json('data.id');

        $client = Client::query()->findOrFail($id);
        $this->assertNotSame('force-id', $client->id);
        $this->assertFalse($client->archived);
        $this->assertFalse($client->is_demo);
    }

    public function test_modification(): void
    {
        $this->actingAsRole(Role::Commercial);
        $client = Client::factory()->create(['name' => 'Ancien nom']);

        $this->putJson("/api/v1/clients/{$client->id}", $this->payload(['name' => 'Nouveau nom']))
            ->assertOk()
            ->assertJsonPath('data.name', 'Nouveau nom');

        $this->assertDatabaseHas('audit_events', ['action' => 'client.modifie']);
    }

    public function test_le_comptable_consulte_mais_ne_modifie_pas(): void
    {
        $this->actingAsRole(Role::Comptable);
        $client = Client::factory()->create();

        $this->getJson("/api/v1/clients/{$client->id}")->assertOk();
        $this->putJson("/api/v1/clients/{$client->id}", $this->payload())->assertStatus(403);
        $this->patchJson("/api/v1/clients/{$client->id}/archive", ['archived' => true])->assertStatus(403);
    }

    public function test_le_magasinier_ne_voit_pas_les_clients(): void
    {
        $this->actingAsRole(Role::Magasinier);
        $client = Client::factory()->create();

        $this->getJson('/api/v1/clients')->assertStatus(403);
        $this->getJson("/api/v1/clients/{$client->id}")->assertStatus(403);
    }

    public function test_archivage_et_restauration_sans_suppression(): void
    {
        $this->actingAsRole(Role::Responsable);
        $client = Client::factory()->create(['name' => 'Client A archiver']);

        $this->patchJson("/api/v1/clients/{$client->id}/archive", ['archived' => true])
            ->assertOk()
            ->assertJsonPath('data.archived', true);

        $this->getJson('/api/v1/clients')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson('/api/v1/clients?includeArchived=true')->assertOk()->assertJsonCount(1, 'data');

        $this->patchJson("/api/v1/clients/{$client->id}/archive", ['archived' => false])->assertOk();
        $this->getJson('/api/v1/clients')->assertOk()->assertJsonCount(1, 'data');

        $this->assertDatabaseHas('audit_events', ['action' => 'client.archive']);
        $this->assertDatabaseHas('audit_events', ['action' => 'client.restaure']);
    }

    public function test_il_n_existe_aucune_route_de_suppression(): void
    {
        $this->actingAsRole(Role::Admin);
        $client = Client::factory()->create();

        $this->deleteJson("/api/v1/clients/{$client->id}")->assertStatus(405);
        $this->assertFalse($client->delete());
        $this->assertDatabaseHas('clients', ['id' => $client->id]);
    }

    public function test_recherche_filtre_et_tri(): void
    {
        $this->actingAsRole(Role::Responsable);
        Client::factory()->create(['name' => 'Zafy', 'type' => 'particulier']);
        Client::factory()->entreprise()->create(['name' => 'Société Mahafaly', 'contact_name' => 'Hery']);
        Client::factory()->create(['name' => 'Andry', 'type' => 'particulier']);

        $names = $this->getJson('/api/v1/clients')->assertOk()->json('data.*.name');
        $this->assertSame(['Andry', 'Société Mahafaly', 'Zafy'], $names);

        $this->getJson('/api/v1/clients?type=entreprise')->assertJsonCount(1, 'data');
        // Recherche sans tenir compte des accents ni de la casse, et aussi sur le contact.
        $this->getJson('/api/v1/clients?search=societe')->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/clients?search=HERY')->assertJsonCount(1, 'data');
        // Les caractères génériques SQL sont traités comme du texte.
        $this->getJson('/api/v1/clients?search=%25')->assertJsonCount(0, 'data');
    }

    public function test_le_compte_client_ne_voit_que_sa_fiche(): void
    {
        $own = Client::factory()->create(['name' => 'Famille Rasoamanana']);
        $other = Client::factory()->create(['name' => 'Autre client']);
        $this->actingAsRole(Role::Client, $own->id);

        $this->getJson('/api/v1/clients')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $own->id);
        $this->getJson('/api/v1/clients?includeArchived=true')->assertJsonCount(1, 'data');
        $this->getJson("/api/v1/clients/{$own->id}")->assertOk();
        $this->getJson("/api/v1/clients/{$other->id}")->assertStatus(404);
    }

    public function test_le_compte_client_ne_peut_ni_modifier_ni_archiver(): void
    {
        $own = Client::factory()->create();
        $this->actingAsRole(Role::Client, $own->id);

        $this->putJson("/api/v1/clients/{$own->id}", $this->payload())->assertStatus(403);
        $this->patchJson("/api/v1/clients/{$own->id}/archive", ['archived' => true])->assertStatus(403);
    }

    public function test_un_compte_client_sans_rattachement_ne_voit_rien(): void
    {
        Client::factory()->create();
        $this->actingAsRole(Role::Client, null);

        $this->getJson('/api/v1/clients')->assertOk()->assertJsonCount(0, 'data');
    }

    public function test_un_compte_suspendu_est_refuse(): void
    {
        $user = $this->makeUser(Role::Responsable, active: false);
        \Laravel\Sanctum\Sanctum::actingAs($user, ['*']);

        $this->getJson('/api/v1/clients')->assertStatus(403);
    }

    public function test_id_inconnu_donne_404(): void
    {
        $this->actingAsRole(Role::Admin);

        $this->getJson('/api/v1/clients/00000000-0000-0000-0000-000000000000')->assertStatus(404);
        $this->getJson('/api/v1/clients/pas-un-uuid')->assertStatus(404);
    }
}
