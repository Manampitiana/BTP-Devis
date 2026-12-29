<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Notifications\ResetPasswordLink;
use App\Services\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Password as PasswordBroker;
use Illuminate\Support\Str;
use Illuminate\Validation\Rules\Password;
use Illuminate\Validation\ValidationException;

use function Illuminate\Support\defer;

/**
 * Mot de passe oublié. La demande répond toujours la même chose : elle ne révèle pas quelles adresses ont un compte.
 * Le lien est valable 60 minutes (config/auth.php), une seule fois, et un compte suspendu n'en reçoit pas.
 */
final class PasswordResetController extends Controller
{
    private const SENT = 'Si un compte actif existe pour cette adresse, un e-mail contenant un lien vient d’être envoyé.';

    private const INVALID = 'Ce lien est invalide ou a expiré. Faites une nouvelle demande.';

    public function __construct(private readonly AuditLogger $audit)
    {
    }

    public function request(Request $request): JsonResponse
    {
        $email = Str::lower($request->validate(['email' => ['required', 'email', 'max:190']])['email']);

        // Envoi après la réponse : la durée de la requête ne doit pas dépendre de l'existence du compte.
        defer(function () use ($email): void {
            $user = User::query()->where('email', $email)->first();
            if (! $user || ! $user->active) {
                return;
            }
            $broker = PasswordBroker::broker();
            // Une demande par minute et par compte.
            if ($broker->getRepository()->recentlyCreatedToken($user)) {
                return;
            }
            $user->notify(new ResetPasswordLink($broker->createToken($user)));
            $this->audit->record('auth.mot_de_passe', 'Lien de réinitialisation demandé pour '.$email, null, $user, 'Anonyme');
        });

        return response()->json(['message' => self::SENT]);
    }

    public function reset(Request $request): JsonResponse
    {
        $data = $request->validate([
            'email' => ['required', 'email', 'max:190'],
            'token' => ['required', 'string', 'max:200'],
            'newPassword' => ['required', 'string', 'max:200', Password::min(10)->letters()->numbers()],
        ]);

        $status = PasswordBroker::broker()->reset(
            [
                'email' => Str::lower($data['email']),
                'token' => $data['token'],
                'password' => $data['newPassword'],
                'active' => true,
            ],
            function (User $user, string $password): void {
                $user->forceFill(['password' => $password, 'must_change_password' => false])->save();
                // Toutes les sessions ouvertes sont fermées.
                $user->tokens()->delete();
                $this->audit->record('auth.mot_de_passe', 'Mot de passe réinitialisé par '.$user->name, null, $user);
            },
        );

        if ($status !== PasswordBroker::PASSWORD_RESET) {
            throw ValidationException::withMessages(['token' => [self::INVALID]]);
        }

        return response()->json(['message' => 'Mot de passe modifié. Vous pouvez vous connecter.']);
    }
}
