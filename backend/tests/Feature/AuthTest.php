<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

final class AuthTest extends TestCase
{
    use RefreshDatabase;

    private const PASSWORD = 'mot-de-passe-test-123';

    private function makeUser(Role $role = Role::Comptable, bool $active = true): User
    {
        $user = User::factory()->create(['password' => self::PASSWORD]);
        $user->forceFill(['role' => $role, 'active' => $active])->save();

        return $user->refresh();
    }

    public function test_connexion_reussie_renvoie_un_jeton_et_le_profil(): void
    {
        $user = $this->makeUser(Role::Comptable);

        $response = $this->postJson('/api/v1/auth/login', ['email' => $user->email, 'password' => self::PASSWORD]);

        $response->assertOk()
            ->assertJsonPath('data.user.role', 'comptable')
            ->assertJsonPath('data.user.email', $user->email)
            ->assertJsonPath('data.user.active', true)
            ->assertJsonMissingPath('data.user.password');
        $this->assertNotEmpty($response->json('data.token'));
        $this->assertNotNull($user->refresh()->last_login_at);
        $this->assertDatabaseHas('audit_events', ['action' => 'auth.connexion', 'user_id' => $user->id]);
    }

    public function test_mauvais_mot_de_passe_et_compte_inconnu_donnent_le_meme_message(): void
    {
        $user = $this->makeUser();

        $wrongPassword = $this->postJson('/api/v1/auth/login', ['email' => $user->email, 'password' => 'faux-mot-de-passe']);
        $unknown = $this->postJson('/api/v1/auth/login', ['email' => 'inconnu@exemple.mg', 'password' => 'faux-mot-de-passe']);

        $wrongPassword->assertStatus(401);
        $unknown->assertStatus(401);
        $this->assertSame($wrongPassword->json('message'), $unknown->json('message'));
    }

    public function test_le_journal_ne_contient_jamais_le_mot_de_passe(): void
    {
        $user = $this->makeUser();
        $secret = 'secret-tres-particulier-987';

        $this->postJson('/api/v1/auth/login', ['email' => $user->email, 'password' => $secret]);

        $this->assertDatabaseHas('audit_events', ['action' => 'auth.echec']);
        $this->assertDatabaseMissing('audit_events', ['label' => $secret]);
        foreach (\App\Models\AuditEvent::all() as $event) {
            $this->assertStringNotContainsString($secret, $event->label);
        }
    }

    public function test_compte_suspendu_refuse_apres_verification_du_mot_de_passe(): void
    {
        $user = $this->makeUser(Role::Comptable, active: false);

        $this->postJson('/api/v1/auth/login', ['email' => $user->email, 'password' => self::PASSWORD])
            ->assertStatus(403);
        $this->assertDatabaseCount('personal_access_tokens', 0);
    }

    public function test_blocage_apres_cinq_echecs_meme_avec_le_bon_mot_de_passe(): void
    {
        $user = $this->makeUser();
        $bad = ['email' => $user->email, 'password' => 'faux-mot-de-passe'];

        for ($i = 1; $i <= 4; $i++) {
            $this->postJson('/api/v1/auth/login', $bad)->assertStatus(401);
        }
        $this->postJson('/api/v1/auth/login', $bad)->assertStatus(429);

        $this->postJson('/api/v1/auth/login', ['email' => $user->email, 'password' => self::PASSWORD])
            ->assertStatus(429)
            ->assertHeader('Retry-After');
    }

    public function test_me_exige_un_jeton(): void
    {
        $this->getJson('/api/v1/auth/me')->assertStatus(401);
        // Sans en-tête Accept : l'API répond quand même en JSON, sans redirection.
        $this->get('/api/v1/auth/me')->assertStatus(401);
    }

    public function test_me_renvoie_le_profil_avec_un_jeton_valide(): void
    {
        $user = $this->makeUser(Role::Metreur);
        $token = $user->createToken('test')->plainTextToken;

        $this->withToken($token)->getJson('/api/v1/auth/me')
            ->assertOk()
            ->assertJsonPath('data.role', 'metreur');
    }

    public function test_un_compte_suspendu_perd_l_acces_meme_avec_un_jeton_valide(): void
    {
        $user = $this->makeUser();
        $token = $user->createToken('test')->plainTextToken;
        $user->forceFill(['active' => false])->save();

        $this->withToken($token)->getJson('/api/v1/auth/me')->assertStatus(403);
        $this->assertDatabaseCount('personal_access_tokens', 0);
    }

    public function test_la_deconnexion_supprime_le_jeton(): void
    {
        $user = $this->makeUser();
        $token = $user->createToken('test')->plainTextToken;
        $this->assertDatabaseCount('personal_access_tokens', 1);

        $this->withToken($token)->postJson('/api/v1/auth/logout')->assertNoContent();

        $this->assertDatabaseCount('personal_access_tokens', 0);
        $this->assertDatabaseHas('audit_events', ['action' => 'auth.deconnexion', 'user_id' => $user->id]);
    }

    public function test_le_journal_est_en_ajout_seul(): void
    {
        $user = $this->makeUser();
        $this->postJson('/api/v1/auth/login', ['email' => $user->email, 'password' => self::PASSWORD]);

        $event = \App\Models\AuditEvent::query()->firstOrFail();
        $originalLabel = $event->label;

        $this->assertFalse($event->update(['label' => 'modifié']));
        $this->assertFalse($event->delete());
        $this->assertDatabaseHas('audit_events', ['id' => $event->id, 'label' => $originalLabel]);
    }
}
