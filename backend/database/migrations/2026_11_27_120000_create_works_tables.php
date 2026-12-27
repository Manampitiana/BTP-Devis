<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Lots de travaux. Jamais supprimés : désactivés.
        Schema::create('work_categories', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            // Unique sans tenir compte de la casse (collation utf8mb4_unicode_ci) ; enregistré en majuscules.
            $table->string('code', 6)->unique();
            $table->string('name', 190);
            $table->string('phase', 20);
            // « position » plutôt que « order », mot réservé en SQL. Exposé sous le nom « order » par l'API.
            $table->unsignedSmallInteger('position');
            $table->boolean('active')->default(true);
            $table->boolean('is_demo')->default(false);
            $table->timestamps();
        });

        // Ouvrages : une unité d'ouvrage, une méthode de métré, une recette (composants).
        Schema::create('work_items', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->string('code', 12)->unique();
            $table->string('name', 190)->index();
            $table->foreignUuid('category_id')->constrained('work_categories')->restrictOnDelete();
            $table->string('unit', 10);
            // Méthode de métré documentée (cahier des charges, 6.3).
            $table->text('measure_method');
            // Ouvrage structurel ou sensible : toute quantité de métré exige une validation humaine.
            $table->boolean('structural')->default(false);
            $table->text('description')->nullable();
            $table->string('recipe_status', 12)->default('brouillon')->index();
            // Qui a validé la recette, et quand. Le nom est conservé tel quel même si le compte change.
            $table->foreignId('validated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('validated_by_name', 190)->nullable();
            $table->timestamp('validated_at')->nullable();
            $table->boolean('active')->default(true);
            $table->boolean('is_demo')->default(false);
            $table->timestamps();
        });

        // Composants d'une recette : quantité de matériau par unité d'ouvrage, perte à part.
        // Une recette s'enregistre d'un bloc : ses composants sont remplacés ensemble.
        Schema::create('recipe_components', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('work_item_id')->constrained('work_items')->restrictOnDelete();
            $table->unsignedSmallInteger('position');
            $table->foreignUuid('material_id')->constrained('materials')->restrictOnDelete();
            // Dans l'unité d'USAGE du matériau, trois décimales (règle des quantités).
            $table->decimal('quantity_per_unit', 14, 3);
            // Taux de perte en %, documenté par l'entreprise, jamais imposé.
            $table->decimal('loss_pct', 5, 2);
            $table->string('technical_ref', 500)->nullable();
            $table->timestamps();

            $table->unique(['work_item_id', 'material_id']);
        });

        // Tarifs de main-d'œuvre : le coût interne et le prix de vente sont séparés (cahier des charges, 5.8).
        Schema::create('labor_rates', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->string('name', 190)->index();
            $table->string('unit', 10);
            // Ariary entiers.
            $table->unsignedBigInteger('cost');
            $table->unsignedBigInteger('price');
            $table->boolean('active')->default(true);
            $table->boolean('is_demo')->default(false);
            // Dernière modification du tarif lui-même (pas de son activation).
            $table->timestamp('last_changed_at');
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('labor_rates');
        Schema::dropIfExists('recipe_components');
        Schema::dropIfExists('work_items');
        Schema::dropIfExists('work_categories');
    }
};
