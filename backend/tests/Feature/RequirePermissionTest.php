<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\Role;
use App\Http\Middleware\EnsureUserIsActive;
use App\Http\Middleware\ForceJsonResponse;
use App\Http\Middleware\RequirePermission;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Route;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

final class RequirePermissionTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        // Route de test : réservée à qui peut « administrer » les utilisateurs.
        Route::middleware([ForceJsonResponse::class, 'auth:sanctum', EnsureUserIsActive::class, RequirePermission::class.':administrer,users'])
            ->get('/api/test-permission', fn () => response()->json(['ok' => true]));
    }

    public function test_admin_passe(): void
    {
        $this->actingAsRole(Role::Admin);

        $this->getJson('/api/test-permission')->assertOk()->assertJsonPath('ok', true);
    }

    public function test_les_autres_profils_sont_refuses(): void
    {
        foreach ([Role::Responsable, Role::Metreur, Role::Commercial, Role::Comptable, Role::Magasinier, Role::Client] as $role) {
            $this->actingAsRole($role);
            $this->getJson('/api/test-permission')->assertStatus(403);
        }
    }

    public function test_un_admin_suspendu_est_refuse(): void
    {
        Sanctum::actingAs($this->makeUser(Role::Admin, active: false), ['*']);

        $this->getJson('/api/test-permission')->assertStatus(403);
    }

    public function test_sans_jeton_401(): void
    {
        $this->getJson('/api/test-permission')->assertStatus(401);
    }
}
