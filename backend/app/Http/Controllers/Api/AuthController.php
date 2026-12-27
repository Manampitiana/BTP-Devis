<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\LoginRequest;
use App\Http\Resources\UserResource;
use App\Models\User;
use App\Services\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;
use Illuminate\Validation\Rules\Password;
use Illuminate\Validation\ValidationException;
use Laravel\Sanctum\PersonalAccessToken;

final class AuthController extends Controller
{
    /** Blocage après 5 échecs (cahier des charges, sécurité). Le frontend de démonstration bloquait 30 s ; ici 5 min. */
    private const MAX_ATTEMPTS = 5;

    private const LOCK_SECONDS = 300;

    private const TOKEN_HOURS = 8;

    public function __construct(private readonly AuditLogger $audit)
    {
    }

    public function login(LoginRequest $request): JsonResponse
    {
        $email = Str::lower($request->validated('email'));
        $throttleKey = 'login|'.$email.'|'.$request->ip();

        if (RateLimiter::tooManyAttempts($throttleKey, self::MAX_ATTEMPTS)) {
            return $this->tooManyAttempts(RateLimiter::availableIn($throttleKey));
        }

        $user = User::query()->where('email', $email)->first();

        // Un hash est toujours vérifié, même pour un compte inconnu : le temps de réponse
        // ne révèle pas quelles adresses existent.
        $passwordOk = Hash::check(
            $request->validated('password'),
            $user?->password ?? Hash::make(Str::random(32)),
        );

        if (! $user || ! $passwordOk) {
            RateLimiter::hit($throttleKey, self::LOCK_SECONDS);
            $this->audit->record('auth.echec', 'Échec de connexion pour '.$email, null, null, 'Anonyme');

            if (RateLimiter::tooManyAttempts($throttleKey, self::MAX_ATTEMPTS)) {
                return $this->tooManyAttempts(RateLimiter::availableIn($throttleKey));
            }

            // Même message pour un compte inconnu et un mauvais mot de passe.
            return response()->json(['message' => 'Adresse e-mail ou mot de passe incorrect.'], Response::HTTP_UNAUTHORIZED);
        }

        if (! $user->active) {
            $this->audit->record('auth.suspendu', 'Connexion refusée : compte suspendu ('.$email.')', null, $user);

            return response()->json(['message' => 'Ce compte est suspendu. Contactez un administrateur.'], Response::HTTP_FORBIDDEN);
        }

        RateLimiter::clear($throttleKey);
        $user->forceFill(['last_login_at' => now()])->save();

        $token = $user->createToken('spa', ['*'], now()->addHours(self::TOKEN_HOURS))->plainTextToken;
        $this->audit->record('auth.connexion', 'Connexion de '.$user->name, null, $user);

        return response()->json([
            'data' => [
                'token' => $token,
                'user' => (new UserResource($user))->resolve($request),
            ],
        ]);
    }

    public function logout(Request $request): Response
    {
        /** @var User $user */
        $user = $request->user();

        $this->audit->record('auth.deconnexion', 'Déconnexion de '.$user->name, null, $user);

        $token = $user->currentAccessToken();
        if ($token instanceof PersonalAccessToken) {
            $token->delete();
        }

        return response()->noContent();
    }

    /**
     * Changement de mot de passe par le titulaire. Exige l'ancien mot de passe, lève l'obligation de
     * changement (compte créé avec un mot de passe provisoire) et ferme toutes les AUTRES sessions.
     */
    public function changePassword(Request $request): JsonResponse
    {
        $data = $request->validate([
            'currentPassword' => ['required', 'string', 'max:200'],
            'newPassword' => ['required', 'string', 'max:200', 'different:currentPassword', Password::min(10)->letters()->numbers()],
        ], [
            'newPassword.different' => 'Le nouveau mot de passe doit être différent de l’ancien.',
        ]);

        /** @var User $user */
        $user = $request->user();

        if (! Hash::check($data['currentPassword'], $user->password)) {
            throw ValidationException::withMessages(['currentPassword' => ['Mot de passe actuel incorrect.']]);
        }

        $user->forceFill(['password' => $data['newPassword'], 'must_change_password' => false])->save();

        $current = $user->currentAccessToken();
        $others = $user->tokens();
        if ($current instanceof PersonalAccessToken) {
            $others = $others->where('id', '!=', $current->id);
        }
        $others->delete();

        $this->audit->record('auth.mot_de_passe', 'Mot de passe changé par '.$user->name, null, $user);

        return response()->json(['data' => (new UserResource($user->refresh()))->resolve($request)]);
    }

    public function me(Request $request): JsonResponse
    {
        return response()->json(['data' => (new UserResource($request->user()))->resolve($request)]);
    }

    private function tooManyAttempts(int $seconds): JsonResponse
    {
        return response()
            ->json(['message' => "Trop de tentatives. Réessayez dans {$seconds} secondes."], Response::HTTP_TOO_MANY_REQUESTS)
            ->header('Retry-After', (string) $seconds);
    }
}
