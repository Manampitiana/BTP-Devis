<?php

declare(strict_types=1);

namespace App\Console\Commands;

use App\Enums\Role;
use App\Models\User;
use App\Services\AuditLogger;
use Illuminate\Console\Command;
use Illuminate\Support\Str;

/**
 * Crée le PREMIER compte administrateur d'une installation. L'application n'a pas d'inscription publique : seul un
 * administrateur crée les comptes (page Utilisateurs). Quand la base est vide, personne ne peut donc se connecter ;
 * cette commande, lancée sur le serveur par la personne qui l'installe, est le point de départ.
 *
 * Le mot de passe est PROVISOIRE : généré, affiché une seule fois, jamais stocké en clair ni écrit dans le journal. Le
 * compte doit le changer dès sa première connexion. Aucun mot de passe n'est accepté en option : il resterait dans
 * l'historique du terminal.
 */
final class CreateAdmin extends Command
{
    protected $signature = 'btp:create-admin {--name= : Nom complet} {--email= : Adresse e-mail (identifiant de connexion)}';

    protected $description = 'Crée un compte administrateur avec un mot de passe provisoire (premier démarrage ou dépannage)';

    public function handle(AuditLogger $audit): int
    {
        $name = trim((string) ($this->option('name') ?? $this->ask('Nom complet')));
        $email = mb_strtolower(trim((string) ($this->option('email') ?? $this->ask('Adresse e-mail'))));

        if (mb_strlen($name) < 2 || mb_strlen($name) > 190) {
            $this->error('Le nom doit compter de 2 à 190 caractères.');

            return self::FAILURE;
        }
        if (filter_var($email, FILTER_VALIDATE_EMAIL) === false || mb_strlen($email) > 190) {
            $this->error('Adresse e-mail invalide.');

            return self::FAILURE;
        }
        if (User::query()->where('email', $email)->exists()) {
            $this->error("Un compte existe déjà pour {$email}. Pour retrouver l’accès : php artisan btp:reset-password {$email}");

            return self::FAILURE;
        }

        $temporaryPassword = Str::password(14, true, true, false);

        $user = new User();
        $user->fill(['name' => $name, 'email' => $email, 'password' => $temporaryPassword]);
        $user->forceFill([
            'role' => Role::Admin,
            'client_id' => null,
            'active' => true,
            'is_demo' => false,
            'must_change_password' => true,
        ])->save();

        $audit->record('utilisateur.cree', "Compte administrateur créé pour {$user->name} (console)", $user->email, null, 'Console');

        $this->info("Administrateur créé : {$user->name} <{$user->email}>");
        $this->line('Mot de passe PROVISOIRE (affiché une seule fois, notez-le maintenant) : '.$temporaryPassword);
        $this->line('Il devra être changé à la première connexion.');

        return self::SUCCESS;
    }
}
