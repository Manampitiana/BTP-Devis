<?php

declare(strict_types=1);

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

/**
 * Factures et paiements de DÉMONSTRATION (mêmes que le frontend, src/services/invoices.ts), sur le devis accepté
 * D-2026-003 (9 823 000 Ar) : acompte et facture intermédiaire émis et payés en partie, solde en brouillon. Données
 * fictives. Identifiants FIXES, identiques à ceux du frontend. À lancer APRÈS DemoEstimatesSeeder. Refuse de
 * s'exécuter en production.
 */
final class DemoInvoicesSeeder extends Seeder
{
    public function run(): void
    {
        if (app()->isProduction()) {
            $this->command?->error('Factures de démonstration refusées en production.');

            return;
        }

        $invoiceId = static fn (int $n): string => sprintf('d3b10000-0000-4000-8000-%012d', $n);
        $paymentId = static fn (int $n): string => sprintf('d3b20000-0000-4000-8000-%012d', $n);

        // [id, numéro, type, libellé, montant, émise le, échéance, statut, créée le]
        $invoices = [
            [$invoiceId(1), 'F-2026-001', 'acompte', 'Acompte de 30 % sur le devis D-2026-003', 2946900, '2026-11-06', '2026-11-30', 'emise', '2026-11-06'],
            [$invoiceId(2), 'F-2026-002', 'intermediaire', 'Facture intermédiaire n° 1, toiture', 3000000, '2026-11-12', '2026-11-19', 'emise', '2026-11-12'],
            [$invoiceId(3), 'F-2026-003', 'solde', 'Solde du devis D-2026-003', 3876100, null, null, 'brouillon', '2026-11-18'],
        ];

        // [id, facture, montant, date, moyen, référence]
        $payments = [
            [$paymentId(1), $invoiceId(1), 2946900, '2026-11-10', 'virement', 'VIR-0001'],
            [$paymentId(2), $invoiceId(2), 1000000, '2026-11-15', 'mobile_money', 'MM-0457'],
        ];

        DB::transaction(function () use ($invoices, $payments): void {
            foreach ($invoices as [$id, $number, $kind, $label, $amount, $issued, $due, $status, $created]) {
                DB::table('invoices')->updateOrInsert(['id' => $id], [
                    'number' => $number,
                    'project_id' => 'd3a20000-0000-4000-8000-000000000003',
                    'estimate_id' => 'd3ad0000-0000-4000-8000-000000000003',
                    'estimate_version_id' => 'd3ae0000-0000-4000-8000-000000000031',
                    'estimate_number' => 'D-2026-003', 'estimate_title' => 'Rénovation maison Tanambao', 'estimate_total' => 9823000,
                    'kind' => $kind, 'label' => $label, 'amount' => $amount, 'issue_date' => $issued, 'due_date' => $due,
                    'base_status' => $status, 'is_demo' => true, 'created_by_name' => 'Njaka Rabe',
                    'created_at' => $created.' 08:00:00', 'updated_at' => $created.' 08:00:00',
                ]);
            }
            foreach ($payments as [$id, $invoice, $amount, $date, $method, $reference]) {
                DB::table('payments')->updateOrInsert(['id' => $id], [
                    'invoice_id' => $invoice, 'amount' => $amount, 'date' => $date, 'method' => $method, 'reference' => $reference,
                    'status' => 'confirme', 'recorded_by_name' => 'Njaka Rabe', 'recorded_at' => $date.' 08:00:00',
                    'created_at' => $date.' 08:00:00', 'updated_at' => $date.' 08:00:00',
                ]);
            }

            // La prochaine facture de l'année continue la série (F-2026-004).
            DB::table('counters')->updateOrInsert(['name' => 'invoice:2026'], ['value' => 3]);
        });
    }
}
