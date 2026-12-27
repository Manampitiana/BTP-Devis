<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Compteurs de références (MAT-001, ...) : une ligne par compteur, verrouillée à chaque attribution.
        Schema::create('counters', function (Blueprint $table): void {
            $table->string('name', 50)->primary();
            $table->unsignedInteger('value')->default(0);
        });

        Schema::create('suppliers', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            // Unique sans tenir compte de la casse ni des accents (collation utf8mb4_unicode_ci).
            $table->string('name', 190)->unique();
            $table->string('contact_name', 190)->nullable();
            $table->string('phone', 40)->nullable();
            $table->string('email', 190)->nullable();
            $table->string('address', 500)->nullable();
            // Région ou ville : sert de « zone » pour comparer les prix.
            $table->string('region', 100)->nullable();
            $table->text('delivery_terms')->nullable();
            $table->text('products')->nullable();
            // Désactivé plutôt que supprimé : les prix déjà saisis gardent leur fournisseur.
            $table->boolean('active')->default(true);
            $table->boolean('is_demo')->default(false);
            $table->timestamps();
        });

        Schema::create('materials', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->string('reference', 20)->unique();
            $table->string('name', 190)->index();
            $table->string('category', 50)->index();
            $table->string('specification', 500)->nullable();
            $table->string('brand', 190)->nullable();
            // Les prix sont exprimés par unité d'achat ; la consommation (ouvrages) par unité d'usage.
            $table->string('purchase_unit', 10);
            $table->string('use_unit', 10);
            // Conversions propres au produit : [{from, to, factor}]. Jamais déduites.
            $table->json('conversions');
            $table->string('status', 10)->default('actif')->index();
            $table->boolean('is_demo')->default(false);
            $table->timestamps();
        });

        // Historique des prix : en ajout seul. Corriger un prix = en ajouter un nouveau.
        Schema::create('material_prices', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('material_id')->constrained('materials')->restrictOnDelete();
            // Ariary entier, par unité d'achat.
            $table->unsignedBigInteger('price');
            $table->date('effective_date');
            $table->foreignUuid('supplier_id')->nullable()->constrained('suppliers')->restrictOnDelete();
            // Nom du fournisseur au moment de la saisie, conservé même si la fiche change.
            $table->string('supplier_name', 190)->nullable();
            $table->string('region', 100);
            $table->string('source', 20);
            $table->string('source_note', 500)->nullable();
            $table->foreignId('recorded_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('recorded_by_name', 190);
            $table->timestamp('recorded_at');
            $table->timestamps();

            $table->index(['material_id', 'effective_date']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('material_prices');
        Schema::dropIfExists('materials');
        Schema::dropIfExists('suppliers');
        Schema::dropIfExists('counters');
    }
};
