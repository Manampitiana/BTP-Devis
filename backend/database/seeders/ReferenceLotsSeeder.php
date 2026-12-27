<?php

declare(strict_types=1);

namespace Database\Seeders;

use App\Models\WorkCategory;
use App\Services\Counter;
use Illuminate\Database\Seeder;

/**
 * Les 12 lots de la bibliothèque indicative du cahier des charges (5.16), SANS données de démonstration : ni prix, ni
 * dosage, ni recette. Utilisable en production :
 *
 *   php artisan db:seed --class=ReferenceLotsSeeder --force
 *
 * Idempotent : un lot dont le code existe déjà n'est pas touché ; les lots ajoutés prennent la suite des positions.
 * Les matériaux, prix, recettes et ouvrages restent à saisir et à valider par l'entreprise (cahier des charges, 6.4).
 */
final class ReferenceLotsSeeder extends Seeder
{
    public function run(Counter $counter): void
    {
        $lots = [
            ['PR', 'Préparation', 'preparation'], ['TE', 'Terrassement', 'terrassement'], ['FO', 'Fondations', 'gros_oeuvre'],
            ['GO', 'Gros œuvre', 'gros_oeuvre'], ['CT', 'Charpente et toiture', 'gros_oeuvre'], ['ME', 'Menuiserie', 'second_oeuvre'],
            ['PL', 'Plomberie', 'second_oeuvre'], ['EL', 'Électricité', 'second_oeuvre'], ['RV', 'Revêtements', 'finition'],
            ['PP', 'Plafonds et peinture', 'finition'], ['EX', 'Extérieurs', 'exterieur'], ['RE', 'Réception', 'finition'],
        ];

        $added = 0;
        WorkCategory::unguarded(function () use ($lots, $counter, &$added): void {
            foreach ($lots as [$code, $name, $phase]) {
                if (WorkCategory::query()->where('code', $code)->exists()) {
                    continue;
                }
                WorkCategory::query()->create([
                    'code' => $code, 'name' => $name, 'phase' => $phase,
                    'position' => $counter->next('work_category_position'), 'active' => true, 'is_demo' => false,
                ]);
                $added++;
            }
        });

        $this->command?->info($added.' lot(s) de référence ajouté(s).');
    }
}
