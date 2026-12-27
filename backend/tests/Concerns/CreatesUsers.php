<?php

declare(strict_types=1);

namespace Tests\Concerns;

use App\Enums\Role;
use App\Models\User;
use Laravel\Sanctum\Sanctum;

trait CreatesUsers
{
    protected function makeUser(Role $role, bool $active = true, ?string $clientId = null): User
    {
        $user = User::factory()->create(['password' => 'mot-de-passe-test-123']);
        $user->forceFill(['role' => $role, 'active' => $active, 'client_id' => $clientId])->save();

        return $user->refresh();
    }

    /** Connecte un utilisateur du profil donné pour les requêtes suivantes du test. */
    protected function actingAsRole(Role $role, ?string $clientId = null): User
    {
        $user = $this->makeUser($role, true, $clientId);
        Sanctum::actingAs($user, ['*']);

        return $user;
    }
}
