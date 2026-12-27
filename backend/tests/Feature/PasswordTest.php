<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Testing\TestResponse;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

final class PasswordTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    private const CURRENT = 'mot-de-passe-test-123';

    /** @param array<string, mixed> $body */
    private function change(string $token, array $body): TestResponse
    {
        return $this->withToken($token)->postJson('/api/v1/auth/password', $body);
    }

    public function test_changement_reussi_leve_l_obligation_et_ferme_les_autres_sessions(): void
    {
        $user = $this->makeUser(Role::Responsable);
        $user->forceFill(['must_change_password' => true])->save();
        $keep = $user->createToken('actuelle')->plainTextToken;
        $user->createToken('autre-appareil');
        $this->assertDatabaseCount('personal_access_tokens', 2);

        $this->change($keep, ['currentPassword' => self::CURRENT, 'newPassword' => 'Nouveau-mot-de-passe-77'])
            ->assertOk()
            ->assertJsonPath('data.mustChangePassword', false);

        $this->assertDatabaseCount('personal_access_tokens', 1);
        $this->assertDatabaseHas('audit_events', ['action' => 'auth.mot_de_passe', 'user_id' => $user->id]);

        $this->postJson('/api/v1/auth/login', ['email' => $user->email, 'password' => 'Nouveau-mot-de-passe-77'])->assertOk();
        $this->postJson('/api/v1/auth/login', ['email' => $user->email, 'password' => self::CURRENT])->assertStatus(401);
    }

    public function test_ancien_mot_de_passe_obligatoire_et_exact(): void
    {
        $user = $this->makeUser(Role::Responsable);
        $token = $user->createToken('t')->plainTextToken;

        $this->change($token, ['newPassword' => 'Nouveau-mot-de-passe-77'])->assertStatus(422)->assertJsonValidationErrors(['currentPassword']);
        $this->change($token, ['currentPassword' => 'faux-mot-de-passe-1', 'newPassword' => 'Nouveau-mot-de-passe-77'])
            ->assertStatus(422)->assertJsonValidationErrors(['currentPassword']);
    }

    public function test_nouveau_mot_de_passe_trop_faible_ou_identique_refuse(): void
    {
        $user = $this->makeUser(Role::Responsable);
        $token = $user->createToken('t')->plainTextToken;

        foreach (['court1', 'uniquementdeslettres', '1234567890123'] as $weak) {
            $this->change($token, ['currentPassword' => self::CURRENT, 'newPassword' => $weak])
                ->assertStatus(422)->assertJsonValidationErrors(['newPassword']);
        }
        $this->change($token, ['currentPassword' => self::CURRENT, 'newPassword' => self::CURRENT])
            ->assertStatus(422)->assertJsonValidationErrors(['newPassword']);
    }

    public function test_tant_que_le_mot_de_passe_provisoire_n_est_pas_change_tout_est_refuse_sauf_me_logout_password(): void
    {
        $user = $this->makeUser(Role::Responsable);
        $user->forceFill(['must_change_password' => true])->save();
        $token = $user->createToken('t')->plainTextToken;

        $this->withToken($token)->getJson('/api/v1/clients')
            ->assertStatus(403)->assertJsonPath('code', 'password_change_required');
        $this->withToken($token)->getJson('/api/v1/audit-events')->assertStatus(403);
        $this->withToken($token)->getJson('/api/v1/auth/me')->assertOk();

        $this->change($token, ['currentPassword' => self::CURRENT, 'newPassword' => 'Nouveau-mot-de-passe-77'])->assertOk();
        $this->withToken($token)->getJson('/api/v1/clients')->assertOk();
    }

    public function test_un_compte_suspendu_ne_peut_pas_changer_de_mot_de_passe(): void
    {
        $user = $this->makeUser(Role::Responsable);
        $token = $user->createToken('t')->plainTextToken;
        $user->forceFill(['active' => false])->save();

        $this->change($token, ['currentPassword' => self::CURRENT, 'newPassword' => 'Nouveau-mot-de-passe-77'])->assertStatus(403);
        $this->assertTrue(Hash::check(self::CURRENT, User::query()->findOrFail($user->id)->password));
    }

    public function test_sans_jeton_401(): void
    {
        $this->postJson('/api/v1/auth/password', ['currentPassword' => 'x', 'newPassword' => 'y'])->assertStatus(401);
    }
}
