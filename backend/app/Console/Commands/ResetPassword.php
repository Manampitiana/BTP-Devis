<?php

declare(strict_types=1);

namespace App\Console\Commands;

use App\Models\User;
use App\Services\AuditLogger;
use Illuminate\Console\Command;
use Illuminate\Support\Str;

/**
 * Remet un mot de passe PROVISOIRE à un compte (par exemple l'administrateur qui a oublié le sien : l'application n'a
 * pas encore de réinitialisation par e-mail). Toutes les connexions ouvertes du compte sont fermées. Le mot de passe est
 * affiché une seule fois et doit être changé à la prochaine connexion.
 */
final class ResetPassword extends Command
{
    protected $signature = 'btp:reset-password {email : Adresse e-mail du compte}';

    protected $description = 'Remet un mot de passe provisoire à un compte et ferme ses connexions ouvertes';

    public function handle(AuditLogger $audit): int
    {
        $email = mb_strtolower(trim((string) $this->argument('email')));
        $user = User::query()->where('email', $email)->first();
        if ($user === null) {
            $this->error("Aucun compte pour {$email}.");

            return self::FAILURE;
        }

        $temporaryPassword = Str::password(14, true, true, false);
        $user->forceFill(['password' => $temporaryPassword, 'must_change_password' => true])->save();
        $user->tokens()->delete();

        $audit->record('utilisateur.mot_de_passe', "Mot de passe provisoire remis à {$user->name} (console)", $user->email, null, 'Console');

        $this->info("Mot de passe remis pour {$user->name} <{$user->email}>.");
        $this->line('Mot de passe PROVISOIRE (affiché une seule fois, notez-le maintenant) : '.$temporaryPassword);
        $this->line('Il devra être changé à la prochaine connexion.');
        if (! $user->active) {
            $this->warn('Attention : ce compte est suspendu. Réactivez-le dans la page Utilisateurs.');
        }

        return self::SUCCESS;
    }
}
