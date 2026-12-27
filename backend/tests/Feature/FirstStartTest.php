<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\AuditEvent;
use App\Models\User;
use App\Models\WorkCategory;
use Database\Seeders\ReferenceLotsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Tests\TestCase;

/** Premier démarrage : pas d'inscription publique, le premier administrateur se crée en console. */
final class FirstStartTest extends TestCase
{
    use RefreshDatabase;

    /** Le mot de passe provisoire affiché par la commande. */
    private function temporaryPassword(): string
    {
        preg_match('/PROVISOIRE[^:]*: (\S+)/', Artisan::output(), $m);

        return $m[1] ?? '';
    }

    public function test_il_n_existe_aucune_inscription_publique(): void
    {
        foreach (['auth/register', 'register', 'users', 'auth/signup'] as $path) {
            $this->postJson('/api/v1/'.$path, ['name' => 'Pirate', 'email' => 'pirate@exemple.mg', 'password' => 'Mot-de-passe-123'])->assertStatus($path === 'users' ? 401 : 404);
        }
        $this->assertSame(0, User::query()->count());
    }

    public function test_le_premier_administrateur_se_connecte_puis_doit_changer_son_mot_de_passe(): void
    {
        $this->assertSame(0, Artisan::call('btp:create-admin', ['--name' => 'Hery Andrianina', '--email' => 'Hery@Exemple.mg']));
        $password = $this->temporaryPassword();
        $this->assertGreaterThanOrEqual(14, strlen($password));

        $user = User::query()->firstOrFail();
        $this->assertSame('hery@exemple.mg', $user->email);
        $this->assertSame(Role::Admin, $user->role);
        $this->assertTrue($user->active);
        $this->assertFalse($user->is_demo);
        $this->assertTrue($user->must_change_password);
        $this->assertNull($user->client_id);
        $this->assertNotSame($password, $user->password);

        $login = $this->postJson('/api/v1/auth/login', ['email' => 'hery@exemple.mg', 'password' => $password])->assertOk();
        $this->assertTrue($login->json('data.user.mustChangePassword'));
        $token = $login->json('data.token');

        // Tant que le mot de passe provisoire n'est pas changé, rien d'autre n'est accessible.
        $this->withToken($token)->getJson('/api/v1/clients')->assertStatus(403);
        $this->withToken($token)->postJson('/api/v1/auth/password', ['currentPassword' => $password, 'newPassword' => 'Nouveau-secret-2026'])->assertOk();
        $this->withToken($token)->getJson('/api/v1/clients')->assertOk();

        // Il peut alors créer les autres comptes.
        $this->withToken($token)->postJson('/api/v1/users', ['name' => 'Njaka Rabe', 'email' => 'njaka@exemple.mg', 'role' => 'responsable'])->assertCreated();
        $this->assertDatabaseHas('audit_events', ['action' => 'utilisateur.cree', 'user_name' => 'Console']);
    }

    public function test_adresse_invalide_nom_trop_court_ou_compte_existant_sont_refuses(): void
    {
        $this->assertSame(1, Artisan::call('btp:create-admin', ['--name' => 'Hery', '--email' => 'pas-un-email']));
        $this->assertSame(1, Artisan::call('btp:create-admin', ['--name' => 'H', '--email' => 'hery@exemple.mg']));
        $this->assertSame(0, User::query()->count());

        $this->assertSame(0, Artisan::call('btp:create-admin', ['--name' => 'Hery Andrianina', '--email' => 'hery@exemple.mg']));
        $this->assertSame(1, Artisan::call('btp:create-admin', ['--name' => 'Autre', '--email' => 'HERY@exemple.mg']));
        $this->assertStringContainsString('btp:reset-password', Artisan::output());
        $this->assertSame(1, User::query()->count());
    }

    public function test_le_mot_de_passe_provisoire_n_est_jamais_journalise(): void
    {
        Artisan::call('btp:create-admin', ['--name' => 'Hery Andrianina', '--email' => 'hery@exemple.mg']);
        $password = $this->temporaryPassword();

        $this->assertNotSame('', $password);
        foreach (AuditEvent::query()->get() as $event) {
            $this->assertStringNotContainsString($password, $event->label.' '.$event->target);
        }
    }

    public function test_remise_d_un_mot_de_passe_provisoire_ferme_les_connexions_ouvertes(): void
    {
        Artisan::call('btp:create-admin', ['--name' => 'Hery Andrianina', '--email' => 'hery@exemple.mg']);
        $first = $this->temporaryPassword();
        $this->postJson('/api/v1/auth/login', ['email' => 'hery@exemple.mg', 'password' => $first])->assertOk();
        $this->assertSame(1, User::query()->firstOrFail()->tokens()->count());

        $this->assertSame(0, Artisan::call('btp:reset-password', ['email' => 'HERY@exemple.mg']));
        $second = $this->temporaryPassword();

        $this->assertNotSame($first, $second);
        $this->assertSame(0, User::query()->firstOrFail()->tokens()->count());
        $this->postJson('/api/v1/auth/login', ['email' => 'hery@exemple.mg', 'password' => $first])->assertStatus(401);
        $this->postJson('/api/v1/auth/login', ['email' => 'hery@exemple.mg', 'password' => $second])->assertOk()->assertJsonPath('data.user.mustChangePassword', true);
        $this->assertTrue(AuditEvent::query()->where('action', 'utilisateur.mot_de_passe')->exists());

        $this->assertSame(1, Artisan::call('btp:reset-password', ['email' => 'inconnu@exemple.mg']));
    }

    public function test_les_lots_de_reference_sont_sans_demonstration_et_le_semis_est_relancable(): void
    {
        $this->seed(ReferenceLotsSeeder::class);

        $this->assertSame(12, WorkCategory::query()->count());
        $this->assertSame(0, WorkCategory::query()->where('is_demo', true)->count());
        $this->assertSame(['PR', 'TE', 'FO', 'GO', 'CT', 'ME', 'PL', 'EL', 'RV', 'PP', 'EX', 'RE'], WorkCategory::query()->orderBy('position')->pluck('code')->all());

        $this->seed(ReferenceLotsSeeder::class);
        $this->assertSame(12, WorkCategory::query()->count());
    }
}
