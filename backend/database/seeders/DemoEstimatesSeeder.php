<?php

declare(strict_types=1);

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

/**
 * Devis de DÉMONSTRATION (mêmes que le frontend, src/services/estimates.ts). Données fictives : les prix sont
 * inventés, ni barème ni référence. Les identifiants des devis et des versions sont FIXES et identiques à ceux du
 * frontend (les factures simulées y renvoient). À lancer APRÈS DemoProjectsSeeder. Refuse de s'exécuter en production.
 *
 * Écrit par le générateur de requêtes : les versions « envoyées » sont déjà figées, les garde-fous des modèles
 * (qui refusent de les modifier) n'ont pas à être contournés.
 */
final class DemoEstimatesSeeder extends Seeder
{
    public function run(): void
    {
        if (app()->isProduction()) {
            $this->command?->error('Devis de démonstration refusés en production.');

            return;
        }

        $estimateId = static fn (int $n): string => sprintf('d3ad0000-0000-4000-8000-%012d', $n);
        $versionId = static fn (int $n): string => sprintf('d3ae0000-0000-4000-8000-%012d', $n);
        $project = static fn (int $n): string => sprintf('d3a20000-0000-4000-8000-%012d', $n);

        // [id, projet, numéro, objet, créé le]
        $estimates = [
            [$estimateId(1), $project(1), 'D-2026-001', 'Gros œuvre et revêtements', '2026-10-18'],
            [$estimateId(2), $project(2), 'D-2026-002', 'Extension, première estimation', '2026-11-12'],
            [$estimateId(3), $project(3), 'D-2026-003', 'Rénovation maison Tanambao', '2026-10-26'],
        ];

        $paymentTerms = 'Acompte à la commande, solde à la réception.';
        $classic = static fn (float $concrete): array => [
            ['GO, Gros œuvre', [
                [null, 'Dalle béton armé', 'm3', $concrete, 420000, 'materiaux'],
                [null, 'Main-d’œuvre maçonnerie', 'j', 20, 25000, 'main_oeuvre'],
            ]],
            ['RV, Revêtements', [
                [null, 'Carrelage 60 × 60, fourniture', 'm2', 48, 45000, 'materiaux'],
                [null, 'Pose de carrelage', 'm2', 48, 12000, 'main_oeuvre'],
            ]],
            ['Transport', [
                [null, 'Livraison des matériaux', 'forfait', 1, 350000, 'transport'],
            ]],
        ];

        // [id, devis, numéro, statut, taux (frais, remise, taxe), validité, conditions, créé le, émis le, répondu le, contenu]
        $versions = [
            [$versionId(11), $estimateId(1), 1, 'envoye', [10, 0, 0], '2026-11-30', $paymentTerms, '2026-10-18', '2026-10-20', null, $classic(12.5)],
            [$versionId(12), $estimateId(1), 2, 'brouillon', [10, 0, 0], '2026-12-31', $paymentTerms, '2026-11-15', null, null, $classic(14)],
            [$versionId(21), $estimateId(2), 1, 'brouillon', [0, 0, 0], null, null, '2026-11-12', null, null, []],
            [$versionId(31), $estimateId(3), 1, 'accepte', [10, 0, 0], '2026-12-15', 'Acompte à la commande, paiements échelonnés, solde à la réception.', '2026-10-26', '2026-10-28', '2026-11-05', [
                ['Rénovation', [
                    [null, 'Réfection de la toiture', 'forfait', 1, 4200000, 'materiaux'],
                    [null, 'Plomberie, reprise du réseau', 'forfait', 1, 1500000, 'sous_traitance'],
                    [null, 'Revêtements de sol', 'm2', 85, 38000, 'materiaux'],
                ]],
            ]],
        ];

        DB::transaction(function () use ($estimates, $versions): void {
            foreach ($estimates as [$id, $projectId, $number, $title, $created]) {
                DB::table('estimates')->updateOrInsert(['id' => $id], [
                    'project_id' => $projectId, 'number' => $number, 'title' => $title, 'is_demo' => true,
                    'created_by_name' => 'Njaka Rabe', 'created_at' => $created.' 08:00:00', 'updated_at' => $created.' 08:00:00',
                ]);
            }

            $sectionN = 0;
            $lineN = 0;
            foreach ($versions as [$id, $estimateId, $number, $status, $rates, $validUntil, $terms, $created, $issued, $responded, $content]) {
                DB::table('estimate_versions')->updateOrInsert(['id' => $id], [
                    'estimate_id' => $estimateId, 'number' => $number, 'status' => $status,
                    'overhead_pct' => $rates[0], 'discount_pct' => $rates[1], 'tax_pct' => $rates[2],
                    'valid_until' => $validUntil, 'payment_terms' => $terms,
                    'created_by_name' => 'Njaka Rabe', 'created_at' => $created.' 08:00:00', 'updated_at' => $created.' 08:00:00',
                    'issued_at' => $issued !== null ? $issued.' 08:00:00' : null,
                    'issued_by_name' => $issued !== null ? 'Njaka Rabe' : null,
                    'responded_at' => $responded !== null ? $responded.' 08:00:00' : null,
                ]);

                // Le contenu est réécrit à chaque exécution : identifiants fixes, donc relançable.
                $sectionIds = DB::table('estimate_sections')->where('estimate_version_id', $id)->pluck('id');
                DB::table('estimate_lines')->whereIn('estimate_section_id', $sectionIds)->delete();
                DB::table('estimate_sections')->where('estimate_version_id', $id)->delete();

                foreach ($content as $s => [$name, $lines]) {
                    $sectionId = sprintf('d3af0000-0000-4000-8000-%012d', ++$sectionN);
                    DB::table('estimate_sections')->insert([
                        'id' => $sectionId, 'estimate_version_id' => $id, 'name' => $name, 'position' => $s + 1,
                        'created_at' => $created.' 08:00:00', 'updated_at' => $created.' 08:00:00',
                    ]);
                    foreach ($lines as $l => [$code, $designation, $unit, $quantity, $price, $category]) {
                        DB::table('estimate_lines')->insert([
                            'id' => sprintf('d3b00000-0000-4000-8000-%012d', ++$lineN),
                            'estimate_section_id' => $sectionId, 'position' => $l + 1, 'code' => $code,
                            'designation' => $designation, 'unit' => $unit, 'quantity' => $quantity, 'unit_price' => $price,
                            'category' => $category, 'source' => 'manual',
                            'created_at' => $created.' 08:00:00', 'updated_at' => $created.' 08:00:00',
                        ]);
                    }
                }
            }

            // Le prochain devis de l'année continue la série (D-2026-004).
            DB::table('counters')->updateOrInsert(['name' => 'estimate:2026'], ['value' => 3]);
        });
    }
}
