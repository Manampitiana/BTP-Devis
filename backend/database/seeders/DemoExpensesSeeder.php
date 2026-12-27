<?php

declare(strict_types=1);

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

/**
 * Dépenses de DÉMONSTRATION (mêmes que le frontend, src/services/expenses.ts) sur le projet de rénovation du devis
 * D-2026-003. Données fictives : fournisseurs et montants inventés. Identifiants FIXES, identiques à ceux du frontend.
 * À lancer APRÈS DemoProjectsSeeder. Refuse de s'exécuter en production.
 */
final class DemoExpensesSeeder extends Seeder
{
    public function run(): void
    {
        if (app()->isProduction()) {
            $this->command?->error('Dépenses de démonstration refusées en production.');

            return;
        }

        // [catégorie, libellé, montant, date, état, fournisseur, référence, note]
        $expenses = [
            ['materiaux', 'Tôles et charpente, acompte fournisseur', 2500000, '2026-11-08', 'depense', 'Quincaillerie démo B', 'FA-114', null],
            ['materiaux', 'Carrelage, première livraison', 1400000, '2026-11-14', 'depense', 'Revêtements démo', null, null],
            ['sous_traitance', 'Plombier, avance sur travaux', 600000, '2026-11-16', 'depense', null, null, null],
            ['materiaux', 'Carrelage, solde de la commande', 1900000, '2026-11-19', 'engage', 'Revêtements démo', 'BC-022', null],
            ['main_oeuvre', 'Main-d’œuvre, toiture', 800000, '2026-11-18', 'depense', null, null, 'Non prévu au devis.'],
        ];

        DB::transaction(function () use ($expenses): void {
            foreach ($expenses as $i => [$category, $label, $amount, $date, $state, $supplier, $reference, $note]) {
                $at = $date.' 08:00:00';
                DB::table('expenses')->updateOrInsert(['id' => sprintf('d3b30000-0000-4000-8000-%012d', $i + 1)], [
                    'project_id' => 'd3a20000-0000-4000-8000-000000000003', 'category' => $category, 'lot' => 'Rénovation',
                    'label' => $label, 'amount' => $amount, 'date' => $date, 'supplier' => $supplier, 'reference' => $reference,
                    'state' => $state, 'note' => $note, 'recorded_by_name' => 'Njaka Rabe', 'recorded_at' => $at,
                    'is_demo' => true, 'created_at' => $at, 'updated_at' => $at, 'deleted_at' => null,
                ]);
            }
        });
    }
}
