<?php

declare(strict_types=1);

namespace Database\Seeders;

use App\Models\Client;
use Illuminate\Database\Seeder;

/**
 * Clients de DÉMONSTRATION (mêmes que le frontend). Données fictives.
 * Les identifiants sont FIXES et identiques à ceux de src/services/clients.ts : les projets simulés du frontend
 * y renvoient tant que les projets ne sont pas branchés sur le serveur.
 * Refuse de s'exécuter en production.
 */
final class DemoClientsSeeder extends Seeder
{
    public function run(): void
    {
        if (app()->isProduction()) {
            $this->command?->error('Clients de démonstration refusés en production.');

            return;
        }

        $clients = [
            [
                'type' => 'particulier', 'id' => 'd3a10000-0000-4000-8000-000000000001', 'name' => 'Rakoto Andriamihaja', 'phone' => '+261 34 00 123 45',
                'email' => 'rakoto@exemple.mg', 'billing_address' => 'Lot II M 45, Ivandry, Antananarivo',
                'site_address' => 'Lot 112, Ambohijatovo, Antsirabe', 'archived' => false, 'created_at' => '2026-09-14',
            ],
            [
                'type' => 'entreprise', 'id' => 'd3a10000-0000-4000-8000-000000000002', 'name' => 'Société Mahafaly Immobilier', 'contact_name' => 'Hery Randrianasolo',
                'phone' => '+261 32 00 456 78', 'email' => 'contact@mahafaly.exemple.mg',
                'billing_address' => 'Immeuble Zital, Ankorondrano, Antananarivo',
                'nif' => '1000000000', 'stat' => '00000000000000', 'archived' => false, 'created_at' => '2026-08-02',
            ],
            [
                'type' => 'particulier', 'id' => 'd3a10000-0000-4000-8000-000000000003', 'name' => 'Famille Rasoamanana', 'phone' => '+261 33 00 789 01',
                'billing_address' => 'Tanambao V, Toamasina', 'archived' => false, 'created_at' => '2026-10-21',
            ],
            [
                'type' => 'entreprise', 'id' => 'd3a10000-0000-4000-8000-000000000004', 'name' => 'Association Fanilo', 'contact_name' => 'Soa Rabemananjara',
                'email' => 'fanilo@exemple.mg', 'billing_address' => 'Analakely, Antananarivo',
                'archived' => true, 'created_at' => '2026-05-10',
            ],
        ];

        Client::unguarded(function () use ($clients): void {
            foreach ($clients as $data) {
                Client::query()->updateOrCreate(['name' => $data['name'], 'is_demo' => true], $data);
            }
        });
    }
}
