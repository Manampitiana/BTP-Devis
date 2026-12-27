<?php

declare(strict_types=1);

namespace Database\Seeders;

use App\Models\LaborRate;
use App\Models\RecipeComponent;
use App\Models\WorkCategory;
use App\Models\WorkItem;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

/**
 * Lots, ouvrages, recettes et tarifs de main-d'œuvre de DÉMONSTRATION (mêmes que le frontend).
 * Données FICTIVES : aucun dosage, rendement, taux de perte ni tarif n'est une référence.
 * Les identifiants sont FIXES et identiques à ceux de src/services/works.ts et labor.ts.
 * À lancer APRÈS DemoCatalogSeeder (les recettes citent les matériaux). Refuse de s'exécuter en production.
 */
final class DemoWorksSeeder extends Seeder
{
    private static function id(string $prefix, int $n): string
    {
        return sprintf('%s-0000-4000-8000-%012d', $prefix, $n);
    }

    public function run(): void
    {
        if (app()->isProduction()) {
            $this->command?->error('Ouvrages de démonstration refusés en production.');

            return;
        }

        $cat = static fn (int $n): string => self::id('d3a80000', $n);
        $mat = static fn (int $n): string => self::id('d3a60000', $n);

        $categories = [
            [1, 'PR', 'Préparation', 'preparation'], [2, 'TE', 'Terrassement', 'terrassement'], [3, 'FO', 'Fondations', 'gros_oeuvre'],
            [4, 'GO', 'Gros œuvre', 'gros_oeuvre'], [5, 'CT', 'Charpente et toiture', 'gros_oeuvre'], [6, 'ME', 'Menuiserie', 'second_oeuvre'],
            [7, 'PL', 'Plomberie', 'second_oeuvre'], [8, 'EL', 'Électricité', 'second_oeuvre'], [9, 'RV', 'Revêtements', 'finition'],
            [10, 'PP', 'Plafonds et peinture', 'finition'], [11, 'EX', 'Extérieurs', 'exterieur'], [12, 'RE', 'Réception', 'finition'],
        ];

        $items = [
            ['n' => 1, 'code' => 'PR-01', 'name' => 'Implantation et piquetage', 'category' => 1, 'unit' => 'forfait', 'structural' => false,
                'measure' => 'Forfait global pour l’emprise du bâtiment, selon le plan d’implantation.', 'status' => 'brouillon', 'components' => []],
            ['n' => 2, 'code' => 'GO-01', 'name' => 'Mortier', 'category' => 4, 'unit' => 'm3', 'structural' => true,
                'measure' => 'Volume mis en œuvre, calculé à partir des dimensions validées de l’ouvrage.', 'status' => 'brouillon',
                'components' => [[1, 1, 250, 0, 'Dosage fictif de démonstration'], [2, 2, 1, 0, 'Dosage fictif de démonstration']]],
            ['n' => 3, 'code' => 'RV-01', 'name' => 'Pose de carrelage 60 × 60', 'category' => 9, 'unit' => 'm2', 'structural' => false,
                'measure' => 'Surface nette à couvrir, ouvertures déduites (voir la formule du métré).', 'status' => 'a_verifier',
                'components' => [[3, 7, 1, 5, 'Taux de perte fictif'], [4, 1, 4, 0, 'Quantité fictive']]],
            ['n' => 4, 'code' => 'PP-01', 'name' => 'Peinture acrylique, 2 couches', 'category' => 10, 'unit' => 'm2', 'structural' => false,
                'measure' => 'Surface à peindre multipliée par le nombre de couches, selon le rendement du fabricant.', 'status' => 'validee',
                'components' => [[5, 8, 0.25, 10, 'Rendement fictif']]],
            // Ouvrages du plan (étape Plan → Métré → Devis) : sans recette ni prix, à compléter par l'entreprise.
            ['n' => 5, 'code' => 'GO-10', 'name' => 'Maçonnerie des murs extérieurs', 'category' => 4, 'unit' => 'm3', 'structural' => true,
                'measure' => 'Volume net : longueur d’axe × hauteur − ouvertures, multiplié par l’épaisseur de chaque mur (quantité issue du plan).', 'status' => 'brouillon', 'components' => []],
            ['n' => 6, 'code' => 'GO-11', 'name' => 'Maçonnerie des cloisons et murs intérieurs', 'category' => 4, 'unit' => 'm2', 'structural' => false,
                'measure' => 'Surface nette : longueur d’axe × hauteur − ouvertures (quantité issue du plan).', 'status' => 'brouillon', 'components' => []],
            ['n' => 7, 'code' => 'GO-12', 'name' => 'Linteaux', 'category' => 4, 'unit' => 'm', 'structural' => true,
                'measure' => 'Longueur : largeur de chaque ouverture plus les appuis de chaque côté (quantité issue du plan).', 'status' => 'brouillon', 'components' => []],
            ['n' => 8, 'code' => 'CT-10', 'name' => 'Toiture', 'category' => 5, 'unit' => 'm2', 'structural' => true,
                'measure' => 'Surface de couverture à partir de l’emprise du plan ; pente et débord à préciser.', 'status' => 'brouillon', 'components' => []],
            ['n' => 9, 'code' => 'ME-10', 'name' => 'Porte intérieure', 'category' => 6, 'unit' => 'u', 'structural' => false,
                'measure' => 'Nombre de portes posées sur le plan, par dimension.', 'status' => 'brouillon', 'components' => []],
            ['n' => 10, 'code' => 'ME-11', 'name' => 'Fenêtre', 'category' => 6, 'unit' => 'u', 'structural' => false,
                'measure' => 'Nombre de fenêtres posées sur le plan, par dimension.', 'status' => 'brouillon', 'components' => []],
            ['n' => 11, 'code' => 'RV-10', 'name' => 'Enduit des murs intérieurs', 'category' => 9, 'unit' => 'm2', 'structural' => false,
                'measure' => 'Surface nette des murs de chaque pièce, ouvertures déduites (voir le métré du plan).', 'status' => 'brouillon', 'components' => []],
            ['n' => 12, 'code' => 'RV-11', 'name' => 'Enduit des façades', 'category' => 9, 'unit' => 'm2', 'structural' => false,
                'measure' => 'Surface des murs extérieurs, ouvertures déduites (quantité issue du plan).', 'status' => 'brouillon', 'components' => []],
            ['n' => 13, 'code' => 'RV-12', 'name' => 'Plinthes', 'category' => 9, 'unit' => 'm', 'structural' => false,
                'measure' => 'Périmètre des pièces moins la largeur des portes (quantité issue du plan).', 'status' => 'brouillon', 'components' => []],
        ];

        $rates = [
            [1, 'Maçon', 'j', 18000, 25000], [2, 'Manœuvre', 'j', 9000, 12000], [3, 'Pose de carrelage', 'm2', 8000, 12000],
            [4, 'Peintre', 'm2', 3000, 4500], [5, 'Électricien', 'j', 20000, 28000],
        ];

        DB::transaction(function () use ($categories, $items, $rates, $cat, $mat): void {
            WorkCategory::unguarded(function () use ($categories, $cat): void {
                foreach ($categories as [$n, $code, $name, $phase]) {
                    WorkCategory::query()->updateOrCreate(['id' => $cat($n)], [
                        'code' => $code, 'name' => $name, 'phase' => $phase, 'position' => $n, 'active' => true, 'is_demo' => true,
                    ]);
                }
            });

            WorkItem::unguarded(function () use ($items, $cat): void {
                foreach ($items as $i) {
                    $validated = $i['status'] === 'validee';
                    WorkItem::query()->updateOrCreate(['id' => self::id('d3a90000', $i['n'])], [
                        'code' => $i['code'], 'name' => $i['name'], 'category_id' => $cat($i['category']), 'unit' => $i['unit'],
                        'measure_method' => $i['measure'], 'structural' => $i['structural'], 'recipe_status' => $i['status'],
                        'validated_by_name' => $validated ? 'Hery R. (démo)' : null,
                        'validated_at' => $validated ? '2026-10-01 08:00:00' : null,
                        'active' => true, 'is_demo' => true,
                    ]);
                }
            });

            RecipeComponent::unguarded(function () use ($items, $mat): void {
                foreach ($items as $i) {
                    foreach ($i['components'] as $position => [$n, $material, $quantity, $loss, $ref]) {
                        RecipeComponent::query()->updateOrCreate(['id' => self::id('d3aa0000', $n)], [
                            'work_item_id' => self::id('d3a90000', $i['n']), 'position' => $position + 1, 'material_id' => $mat($material),
                            'quantity_per_unit' => $quantity, 'loss_pct' => $loss, 'technical_ref' => $ref,
                        ]);
                    }
                }
            });

            LaborRate::unguarded(function () use ($rates): void {
                foreach ($rates as [$n, $name, $unit, $cost, $price]) {
                    LaborRate::query()->updateOrCreate(['id' => self::id('d3ab0000', $n)], [
                        'name' => $name, 'unit' => $unit, 'cost' => $cost, 'price' => $price,
                        'active' => true, 'is_demo' => true, 'last_changed_at' => '2026-10-01 08:00:00',
                    ]);
                }
            });

            // Le compteur de position des lots repart après les lots de démonstration.
            DB::table('counters')->updateOrInsert(['name' => 'work_category_position'], ['value' => 12]);
        });
    }
}
