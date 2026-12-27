<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\AuditEvent;
use App\Models\Client;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

final class UsersTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    /** @return array<string, mixed> */
    private function payload(array $override = []): array
    {
        return array_merge(['name' => 'Nouvel Utilisateur', 'email' => 'nouveau@exemple.mg', 'role' => 'metreur'], $override);
    }

    public function test_seul_l_admin_accede_a_la_gestion_des_comptes(): void
    {
        $this->getJson('/api/v1/users')->assertStatus(401);

        foreach ([Role::Responsable, Role::Metreur, Role::Commercial, Role::Comptable, Role::Magasinier, Role::Client] as $role) {
            $this->actingAsRole($role);
            $this->getJson('/api/v1/users')->assertStatus(403);
            $this->postJson('/api/v1/users', $this->payload())->assertStatus(403);
        }
        $this->assertSame(6, User::query()->count());

        $this->actingAsRole(Role::Admin);
        $this->getJson('/api/v1/users')->assertOk()->assertJsonCount(7, 'data');
    }

    public function test_creation_avec_mot_de_passe_provisoire_a_changer(): void
    {
        $this->actingAsRole(Role::Admin);

        $response = $this->postJson('/api/v1/users', $this->payload())
            ->assertCreated()
            ->assertJsonPath('data.role', 'metreur')
            ->assertJsonPath('data.active', true)
            ->assertJsonPath('data.mustChangePassword', true)
            ->assertJsonMissingPath('data.password');
        $this->assertStringContainsString('no-store', (string) $response->headers->get('Cache-Control'));

        $temporary = $response->json('temporaryPassword');
        $this->assertIsString($temporary);
        $this->assertGreaterThanOrEqual(14, strlen($temporary));

        // Le mot de passe provisoire fonctionne, et la réponse de connexion signale qu'il faut le changer.
        $this->postJson('/api/v1/auth/login', ['email' => 'nouveau@exemple.mg', 'password' => $temporary])
            ->assertOk()
            ->assertJsonPath('data.user.mustChangePassword', true);

        // Jamais de mot de passe dans le journal.
        $this->assertDatabaseHas('audit_events', ['action' => 'utilisateur.cree']);
        foreach (AuditEvent::all() as $event) {
            $this->assertStringNotContainsString($temporary, $event->label.$event->target);
        }
    }

    public function test_email_unique_sans_tenir_compte_de_la_casse(): void
    {
        $this->actingAsRole(Role::Admin);
        $this->postJson('/api/v1/users', $this->payload(['email' => 'doublon@exemple.mg']))->assertCreated();

        $this->postJson('/api/v1/users', $this->payload(['email' => 'DOUBLON@Exemple.mg']))
            ->assertStatus(422)
            ->assertJsonValidationErrors(['email']);
    }

    public function test_un_compte_client_doit_etre_rattache_a_un_client_existant(): void
    {
        $this->actingAsRole(Role::Admin);

        $this->postJson('/api/v1/users', $this->payload(['role' => 'client']))
            ->assertStatus(422)->assertJsonValidationErrors(['clientId']);
        $this->postJson('/api/v1/users', $this->payload(['role' => 'client', 'clientId' => '00000000-0000-0000-0000-000000000000']))
            ->assertStatus(422)->assertJsonValidationErrors(['clientId']);

        $client = Client::factory()->create();
        $this->postJson('/api/v1/users', $this->payload(['role' => 'client', 'clientId' => $client->id]))
            ->assertCreated()
            ->assertJsonPath('data.clientId', $client->id);
    }

    public function test_un_profil_non_client_n_est_jamais_rattache_a_un_client(): void
    {
        $this->actingAsRole(Role::Admin);
        $client = Client::factory()->create();

        $this->postJson('/api/v1/users', $this->payload(['role' => 'metreur', 'clientId' => $client->id]))
            ->assertCreated()
            ->assertJsonPath('data.clientId', null);
    }

    public function test_une_requete_ne_force_ni_demo_ni_mot_de_passe_ni_statut(): void
    {
        $this->actingAsRole(Role::Admin);

        $this->postJson('/api/v1/users', $this->payload([
            'isDemo' => true, 'active' => false, 'mustChangePassword' => false, 'password' => 'impose-par-requete-1',
        ]))->assertCreated();

        $created = User::query()->where('email', 'nouveau@exemple.mg')->firstOrFail();
        $this->assertFalse($created->is_demo);
        $this->assertTrue($created->active);
        $this->assertTrue($created->must_change_password);
        $this->postJson('/api/v1/auth/login', ['email' => 'nouveau@exemple.mg', 'password' => 'impose-par-requete-1'])->assertStatus(401);
    }

    public function test_modification_d_un_autre_compte_et_changement_de_profil_journalise(): void
    {
        $this->actingAsRole(Role::Admin);
        $target = $this->makeUser(Role::Metreur);

        $this->putJson("/api/v1/users/{$target->id}", $this->payload(['name' => 'Nom modifié', 'email' => 'modifie@exemple.mg', 'role' => 'comptable']))
            ->assertOk()
            ->assertJsonPath('data.name', 'Nom modifié')
            ->assertJsonPath('data.role', 'comptable');

        $this->assertDatabaseHas('audit_events', ['action' => 'utilisateur.role']);
    }

    public function test_on_ne_change_pas_son_propre_profil_mais_on_peut_changer_son_nom(): void
    {
        $admin = $this->actingAsRole(Role::Admin);

        $this->putJson("/api/v1/users/{$admin->id}", $this->payload(['email' => $admin->email, 'role' => 'metreur']))
            ->assertStatus(422)->assertJsonValidationErrors(['role']);
        $this->assertSame(Role::Admin, $admin->refresh()->role);

        $this->putJson("/api/v1/users/{$admin->id}", $this->payload(['name' => 'Nouveau nom admin', 'email' => $admin->email, 'role' => 'admin']))
            ->assertOk()
            ->assertJsonPath('data.name', 'Nouveau nom admin');
    }

    public function test_suspension_ferme_les_jetons_refuse_la_connexion_puis_reactivation(): void
    {
        $this->actingAsRole(Role::Admin);
        $target = $this->makeUser(Role::Metreur);
        $target->createToken('t1');
        $target->createToken('t2');
        $this->assertDatabaseCount('personal_access_tokens', 2);

        $this->patchJson("/api/v1/users/{$target->id}/active", ['active' => false])
            ->assertOk()
            ->assertJsonPath('data.active', false);
        $this->assertDatabaseCount('personal_access_tokens', 0);
        $this->assertDatabaseHas('audit_events', ['action' => 'utilisateur.suspendu']);

        $this->postJson('/api/v1/auth/login', ['email' => $target->email, 'password' => 'mot-de-passe-test-123'])->assertStatus(403);

        $this->patchJson("/api/v1/users/{$target->id}/active", ['active' => true])->assertOk();
        $this->assertDatabaseHas('audit_events', ['action' => 'utilisateur.reactive']);
        $this->postJson('/api/v1/auth/login', ['email' => $target->email, 'password' => 'mot-de-passe-test-123'])->assertOk();
    }

    public function test_on_ne_suspend_pas_son_propre_compte(): void
    {
        $admin = $this->actingAsRole(Role::Admin);

        $this->patchJson("/api/v1/users/{$admin->id}/active", ['active' => false])
            ->assertStatus(422)->assertJsonValidationErrors(['active']);
        $this->assertTrue($admin->refresh()->active);
    }

    public function test_champ_active_obligatoire_et_booleen(): void
    {
        $this->actingAsRole(Role::Admin);
        $target = $this->makeUser(Role::Metreur);

        $this->patchJson("/api/v1/users/{$target->id}/active", [])->assertStatus(422)->assertJsonValidationErrors(['active']);
        $this->patchJson("/api/v1/users/{$target->id}/active", ['active' => 'peut-etre'])->assertStatus(422);
    }

    public function test_identifiant_inconnu_ou_mal_forme_donne_404(): void
    {
        $this->actingAsRole(Role::Admin);

        $this->putJson('/api/v1/users/999999', $this->payload())->assertStatus(404);
        $this->putJson('/api/v1/users/abc', $this->payload())->assertStatus(404);
        $this->patchJson('/api/v1/users/999999/active', ['active' => false])->assertStatus(404);
    }
}
