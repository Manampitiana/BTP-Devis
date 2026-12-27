<?php

declare(strict_types=1);

namespace App\Policies;

use App\Enums\Role;
use App\Models\Client;
use App\Models\User;

/**
 * Le profil « client » n'a pas le droit « consulter clients » dans la matrice (page Clients interdite),
 * mais le portail a besoin de lire SA fiche (en-tête des devis et factures).
 * Le filtre Client::scopeVisibleTo garantit qu'il n'en voit pas d'autre.
 */
final class ClientPolicy
{
    private function isClientAccount(User $user): bool
    {
        return $user->active && $user->role === Role::Client;
    }

    public function viewAny(User $user): bool
    {
        return $user->hasPermission('consulter', 'clients') || $this->isClientAccount($user);
    }

    public function view(User $user, Client $client): bool
    {
        return $user->hasPermission('consulter', 'clients')
            || ($this->isClientAccount($user) && $user->client_id === $client->id);
    }

    public function update(User $user, Client $client): bool
    {
        return $user->hasPermission('modifier', 'clients');
    }

    public function archive(User $user, Client $client): bool
    {
        return $user->hasPermission('modifier', 'clients');
    }
}
