<?php

declare(strict_types=1);

namespace App\Policies;

use App\Enums\ProjectStatus;
use App\Enums\Role;
use App\Models\Project;
use App\Models\User;

/**
 * Le profil « client » consulte les projets de SON client (la matrice le prévoit) ; le filtre
 * Project::scopeVisibleTo garantit qu'il n'en voit pas d'autre.
 */
final class ProjectPolicy
{
    public function viewAny(User $user): bool
    {
        return $user->hasPermission('consulter', 'projects');
    }

    public function view(User $user, Project $project): bool
    {
        if (! $user->hasPermission('consulter', 'projects')) {
            return false;
        }

        return $user->role !== Role::Client || $user->client_id === $project->client_id;
    }

    public function update(User $user, Project $project): bool
    {
        return $user->hasPermission('modifier', 'projects');
    }

    /** Passer un projet à « validé » est une décision : droit « valider ». Les autres statuts : droit « modifier ». */
    public function changeStatus(User $user, Project $project, ProjectStatus $to): bool
    {
        return $user->hasPermission($to === ProjectStatus::Valide ? 'valider' : 'modifier', 'projects');
    }
}
