<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Enums\Role;
use App\Http\Controllers\Controller;
use App\Http\Requests\UserRequest;
use App\Http\Resources\UserResource;
use App\Models\User;
use App\Services\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Gestion des comptes : réservée aux administrateurs (middleware RequirePermission sur les routes,
 * et UserRequest::authorize pour la création et la modification).
 */
final class UserController extends Controller
{
    public function __construct(private readonly AuditLogger $audit) {}

    public function index(Request $request): JsonResponse
    {
        $users = User::query()->orderBy('name')->get();

        return response()->json(['data' => UserResource::collection($users)->resolve($request)]);
    }

    /**
     * Crée le compte avec un mot de passe provisoire, renvoyé UNE SEULE FOIS dans cette réponse
     * (jamais stocké en clair ni journalisé). Le compte doit le changer à sa première connexion.
     */
    public function store(UserRequest $request): JsonResponse
    {
        $data = $request->toData();
        $temporaryPassword = Str::password(14, true, true, false);

        $user = new User();
        $user->fill(['name' => $data['name'], 'email' => $data['email'], 'password' => $temporaryPassword]);
        $user->forceFill([
            'role' => $data['role'],
            'client_id' => $data['clientId'],
            'active' => true,
            'is_demo' => false,
            'must_change_password' => true,
        ])->save();

        $this->audit->record('utilisateur.cree', 'Compte créé pour ' . $user->name . ' (' . $user->role->value . ')', $user->email);

        return response()
            ->json([
                'data' => (new UserResource($user->refresh()))->resolve($request),
                'temporaryPassword' => $temporaryPassword,
            ], 201)
            ->header('Cache-Control', 'no-store');
    }

    public function update(UserRequest $request, string $user): JsonResponse
    {
        $id = $this->id($user);
        $actor = $this->actor($request);
        $data = $request->toData();

        [$target, $oldRole] = DB::transaction(function () use ($id, $actor, $data): array {
            $target = User::query()->lockForUpdate()->findOrFail($id);
            $oldRole = $target->role;

            if ($actor->is($target) && $data['role'] !== $oldRole) {
                throw ValidationException::withMessages(['role' => ['Vous ne pouvez pas modifier votre propre profil.']]);
            }
            if ($oldRole === Role::Admin && $data['role'] !== Role::Admin && $target->active && $this->activeAdmins() <= 1) {
                throw ValidationException::withMessages(['role' => ['Il doit rester au moins un administrateur actif.']]);
            }

            $target->fill(['name' => $data['name'], 'email' => $data['email']]);
            $target->forceFill(['role' => $data['role'], 'client_id' => $data['clientId']])->save();

            return [$target, $oldRole];
        });

        if ($oldRole !== $target->role) {
            $this->audit->record(
                'utilisateur.role',
                'Profil de ' . $target->name . ' changé : ' . $oldRole->value . ' vers ' . $target->role->value,
                $target->email,
            );
        } else {
            $this->audit->record('utilisateur.modifie', 'Compte de ' . $target->name . ' modifié', $target->email);
        }

        return response()->json(['data' => (new UserResource($target->refresh()))->resolve($request)]);
    }

    /** Suspend ou réactive un compte. Un compte suspendu perd aussitôt ses jetons. */
    public function setActive(Request $request, string $user): JsonResponse
    {
        $request->validate(['active' => ['required', 'boolean']]);
        $active = $request->boolean('active');
        $id = $this->id($user);
        $actor = $this->actor($request);

        $target = DB::transaction(function () use ($id, $actor, $active): User {
            $target = User::query()->lockForUpdate()->findOrFail($id);

            if (! $active && $actor->is($target)) {
                throw ValidationException::withMessages(['active' => ['Vous ne pouvez pas suspendre votre propre compte.']]);
            }
            // Défense en profondeur : empêche, même en cas d'accès simultanés, de suspendre le dernier administrateur actif.
            if (! $active && $target->role === Role::Admin && $target->active && $this->activeAdmins() <= 1) {
                throw ValidationException::withMessages(['active' => ['Il doit rester au moins un administrateur actif.']]);
            }

            $target->forceFill(['active' => $active])->save();
            if (! $active) {
                $target->tokens()->delete();
            }

            return $target;
        });

        $this->audit->record(
            $active ? 'utilisateur.reactive' : 'utilisateur.suspendu',
            'Compte de ' . $target->name . ($active ? ' réactivé' : ' suspendu'),
            $target->email,
        );

        return response()->json(['data' => (new UserResource($target->refresh()))->resolve($request)]);
    }

    /** Nombre d'administrateurs actifs, lignes verrouillées pour la durée de la transaction. */
    private function activeAdmins(): int
    {
        return User::query()->where('role', Role::Admin->value)->where('active', true)->lockForUpdate()->count();
    }

    /** Les identifiants des comptes sont des entiers : toute autre forme est « introuvable ». */
    private function id(string $raw): int
    {
        abort_unless(ctype_digit($raw), 404);

        return (int) $raw;
    }

    private function actor(Request $request): User
    {
        /** @var User $actor */
        $actor = $request->user();

        return $actor;
    }
}
