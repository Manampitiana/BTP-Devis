<?php

declare(strict_types=1);

namespace Database\Seeders;

use App\Models\Material;
use App\Models\MaterialPrice;
use App\Models\Supplier;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

/**
 * Fournisseurs, matériaux et prix de DÉMONSTRATION (mêmes que le frontend). Données FICTIVES :
 * les prix sont inventés et ne constituent ni un barème ni une référence.
 * Les identifiants sont FIXES et identiques à ceux de src/services/suppliers.ts et catalog.ts :
 * les ouvrages et le métré simulés du frontend y renvoient tant qu'ils ne sont pas branchés.
 * Refuse de s'exécuter en production.
 */
final class DemoCatalogSeeder extends Seeder
{
    private const S1 = 'd3a50000-0000-4000-8000-000000000001';

    private const S2 = 'd3a50000-0000-4000-8000-000000000002';

    private const S3 = 'd3a50000-0000-4000-8000-000000000003';

    private const S4 = 'd3a50000-0000-4000-8000-000000000004';

    private const S5 = 'd3a50000-0000-4000-8000-000000000005';

    public function run(): void
    {
        if (app()->isProduction()) {
            $this->command?->error('Catalogue de démonstration refusé en production.');

            return;
        }

        $suppliers = [
            ['id' => self::S1, 'name' => 'Quincaillerie démo A', 'contact_name' => 'Rivo Andry', 'phone' => '+261 20 00 100 01',
                'email' => 'a@exemple.mg', 'address' => 'Lot 10, Analakely, Antananarivo', 'region' => 'Antananarivo',
                'delivery_terms' => 'Livraison à Antananarivo sous 2 jours ouvrés. Minimum de commande à convenir.',
                'products' => 'Ciment, fer à béton, quincaillerie, carrelage.'],
            ['id' => self::S2, 'name' => 'Quincaillerie démo B', 'contact_name' => 'Mamy Rakoto', 'phone' => '+261 20 00 100 02',
                'region' => 'Antananarivo', 'delivery_terms' => 'Retrait au dépôt, ou livraison payante selon la distance.',
                'products' => 'Ciment, sable, fer à béton, tôles.'],
            ['id' => self::S3, 'name' => 'Carrière démo', 'contact_name' => 'Hasina Ravelo', 'phone' => '+261 20 00 100 03',
                'region' => 'Antsirabe', 'delivery_terms' => 'Enlèvement sur site, ou livraison en camion avec supplément de transport.',
                'products' => 'Sable de rivière, gravillon.'],
            ['id' => self::S4, 'name' => 'Briqueterie démo', 'phone' => '+261 20 00 100 04', 'region' => 'Antsirabe',
                'delivery_terms' => 'Livraison par palette, délai de 5 jours.', 'products' => 'Briques cuites.'],
            ['id' => self::S5, 'name' => 'Revêtements démo', 'contact_name' => 'Soa Randria', 'phone' => '+261 20 00 100 05',
                'email' => 'revetements@exemple.mg', 'region' => 'Antananarivo',
                'delivery_terms' => 'Livraison sur chantier sous 3 jours. Casse non reprise.', 'products' => 'Carrelage, faïence, colle et joints.'],
        ];
        $supplierNames = array_column($suppliers, 'name', 'id');

        $material = static fn (int $n, string $name, string $category, string $purchase, string $use, array $extra = []): array => array_merge([
            'id' => sprintf('d3a60000-0000-4000-8000-%012d', $n),
            'reference' => sprintf('MAT-%03d', $n),
            'name' => $name, 'category' => $category, 'purchase_unit' => $purchase, 'use_unit' => $use,
            'conversions' => [], 'status' => 'actif', 'created_at' => '2026-09-01',
        ], $extra);

        $materials = [
            $material(1, 'Ciment CPJ 42,5', 'Liants', 'sac', 'kg', ['specification' => 'Sac de 50 kg', 'brand' => 'Marque démo',
                'conversions' => [['from' => 'sac', 'to' => 'kg', 'factor' => 50]]]),
            $material(2, 'Sable de rivière', 'Granulats', 'm3', 'm3'),
            $material(3, 'Gravillon 15/25', 'Granulats', 'm3', 'm3'),
            $material(4, 'Brique cuite pleine', 'Maçonnerie', 'u', 'u'),
            $material(5, 'Fer à béton Ø10', 'Ferraillage', 'u', 'm', ['specification' => 'Barre de 12 m',
                'conversions' => [['from' => 'u', 'to' => 'm', 'factor' => 12]]]),
            $material(6, 'Tôle ondulée galvanisée', 'Couverture', 'u', 'u'),
            $material(7, 'Carrelage 60 × 60', 'Revêtements', 'm2', 'm2', ['specification' => 'Grès cérame, 1er choix']),
            $material(8, 'Peinture acrylique', 'Peinture', 'u', 'L', ['specification' => 'Seau de 20 L',
                'conversions' => [['from' => 'u', 'to' => 'L', 'factor' => 20]]]),
        ];
        $m = static fn (int $n): string => sprintf('d3a60000-0000-4000-8000-%012d', $n);

        // [matériau, prix en Ar, date d'effet, fournisseur, source]. Le matériau 8 n'a volontairement aucun
        // prix (alerte « prix manquant ») ; les prix « concurrents » sont antérieurs aux prix courants.
        $prices = [
            [1, 30000, '2026-07-10', self::S1, 'devis_fournisseur'],
            [1, 31000, '2026-09-12', self::S1, 'facture'],
            [1, 32000, '2026-11-02', self::S1, 'facture'],
            [2, 45000, '2026-10-20', self::S3, 'marche'],
            [3, 90000, '2026-06-15', self::S3, 'devis_fournisseur'],
            [4, 350, '2026-10-30', self::S4, 'facture'],
            [5, 18500, '2026-09-25', self::S2, 'devis_fournisseur'],
            [6, 38000, '2026-05-10', self::S2, 'devis_fournisseur'],
            [7, 45000, '2026-11-05', self::S5, 'devis_fournisseur'],
            [1, 31500, '2026-10-30', self::S2, 'devis_fournisseur'],
            [2, 47000, '2026-10-15', self::S2, 'devis_fournisseur'],
            [5, 18900, '2026-09-20', self::S1, 'devis_fournisseur'],
            [7, 43500, '2026-11-01', self::S1, 'devis_fournisseur'],
        ];

        DB::transaction(function () use ($suppliers, $materials, $prices, $supplierNames, $m): void {
            Supplier::unguarded(function () use ($suppliers): void {
                foreach ($suppliers as $data) {
                    Supplier::query()->updateOrCreate(['id' => $data['id']], $data + ['active' => true, 'is_demo' => true, 'created_at' => '2026-06-01']);
                }
            });
            Material::unguarded(function () use ($materials): void {
                foreach ($materials as $data) {
                    Material::query()->updateOrCreate(['id' => $data['id']], $data + ['is_demo' => true]);
                }
            });
            MaterialPrice::unguarded(function () use ($prices, $supplierNames, $m): void {
                foreach ($prices as $i => [$n, $amount, $date, $supplierId, $source]) {
                    $id = sprintf('d3a70000-0000-4000-8000-%012d', $i + 1);
                    // Un prix est en ajout seul : on ne le réécrit pas si le seeder est relancé.
                    if (MaterialPrice::query()->whereKey($id)->exists()) {
                        continue;
                    }
                    MaterialPrice::query()->create([
                        'id' => $id, 'material_id' => $m($n), 'price' => $amount, 'effective_date' => $date,
                        'supplier_id' => $supplierId, 'supplier_name' => $supplierNames[$supplierId], 'region' => 'Antananarivo',
                        'source' => $source, 'recorded_by_name' => 'Njaka Rabe', 'recorded_at' => $date.' 08:00:00',
                    ]);
                }
            });

            // Le compteur de références repart après les matériaux de démonstration (MAT-008).
            DB::table('counters')->updateOrInsert(['name' => 'materials'], ['value' => 8]);
        });
    }
}
