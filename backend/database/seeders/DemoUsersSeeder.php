<?php

declare(strict_types=1);

namespace Database\Seeders;

use App\Enums\Role;
use App\Models\Client;
use App\Models\User;
use Illuminate\Database\Seeder;

/**
 * Comptes de DÉMONSTRATION (mêmes que le frontend). Mot de passe : demo1234.
 * Refuse de s'exécuter en production.
 * À lancer APRÈS DemoClientsSeeder : le compte « client » est rattaché à Famille Rasoamanana.
 */
final class DemoUsersSeeder extends Seeder
{
    public function run(): void
    {
        if (app()->isProduction()) {
            $this->command?->error('Comptes de démonstration refusés en production.');

            return;
        }

        $clientId = Client::query()->where('name', 'Famille Rasoamanana')->where('is_demo', true)->value('id');

        $accounts = [
            ['Hery Andrianina', 'admin@exemple.mg', Role::Admin, null],
            ['Njaka Rabe', 'responsable@exemple.mg', Role::Responsable, null],
            ['Tiana Raharison', 'metreur@exemple.mg', Role::Metreur, null],
            ['Mialy Razafy', 'commercial@exemple.mg', Role::Commercial, null],
            ['Fanja Ramanana', 'comptable@exemple.mg', Role::Comptable, null],
            ['Lova Rakoto', 'magasinier@exemple.mg', Role::Magasinier, null],
        ];
        if ($clientId !== null) {
            $accounts[] = ['Mme Rasoamanana', 'client@exemple.mg', Role::Client, $clientId];
        }

        User::unguarded(function () use ($accounts): void {
            foreach ($accounts as [$name, $email, $role, $clientId]) {
                User::query()->updateOrCreate(
                    ['email' => $email],
                    [
                        'name' => $name, 'password' => 'demo1234', 'role' => $role,
                        'client_id' => $clientId, 'active' => true, 'is_demo' => true,
                    ],
                );
            }
        });
    }
}
