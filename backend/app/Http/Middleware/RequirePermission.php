<?php

declare(strict_types=1);

namespace App\Http\Middleware;

use App\Models\User;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Refuse la requête si le profil connecté n'a pas le droit demandé.
 * Usage dans les routes : ->middleware(RequirePermission::class.':consulter,clients')
 */
final class RequirePermission
{
    public function handle(Request $request, Closure $next, string $action, string $resource): Response
    {
        $user = $request->user();

        if (! $user instanceof User || ! $user->hasPermission($action, $resource)) {
            abort(403, 'Accès refusé : votre profil n’a pas le droit d’effectuer cette action.');
        }

        return $next($request);
    }
}
