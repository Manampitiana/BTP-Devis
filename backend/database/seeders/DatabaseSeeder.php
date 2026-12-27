<?php

declare(strict_types=1);

namespace Database\Seeders;

use Illuminate\Database\Seeder;

final class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        // Ordre important : les clients d'abord (le compte « client » et les projets y sont rattachés),
        // les matériaux avant les ouvrages (les recettes citent les matériaux), et les projets et les ouvrages
        // avant le métré (les lignes citent les pièces et les ouvrages), et les projets avant les devis.
        $this->call([
            DemoClientsSeeder::class,
            DemoUsersSeeder::class,
            DemoProjectsSeeder::class,
            DemoCatalogSeeder::class,
            DemoWorksSeeder::class,
            DemoMetreSeeder::class,
            DemoEstimatesSeeder::class,
            DemoInvoicesSeeder::class,
            DemoExpensesSeeder::class,
        ]);
    }
}
