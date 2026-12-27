<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('estimates', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            // D-AAAA-NNN, attribué par le serveur (table counters, ligne verrouillée dans la transaction).
            $table->string('number', 20)->unique();
            $table->string('title', 190);
            $table->boolean('is_demo')->default(false);
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('created_by_name', 190);
            $table->timestamps();
        });

        // Une version = un état figeable du devis. Seul un brouillon se modifie ; une nouvelle version repart d'une copie.
        Schema::create('estimate_versions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('estimate_id')->constrained('estimates')->restrictOnDelete();
            $table->unsignedInteger('number');
            $table->string('status', 20)->default('brouillon')->index();
            // Taux saisis par l'entreprise (aucun taux fiscal imposé), en pourcentage à 2 décimales.
            $table->decimal('overhead_pct', 5, 2)->default(0);
            $table->decimal('discount_pct', 5, 2)->default(0);
            $table->decimal('tax_pct', 5, 2)->default(0);
            $table->date('valid_until')->nullable();
            $table->text('payment_terms')->nullable();
            $table->text('exclusions')->nullable();
            // Totaux au moment de l'émission, conservés tels quels (CA-08, CA-09). Null tant que la version n'est pas émise.
            $table->json('issued_totals')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('created_by_name', 190);
            $table->timestamp('issued_at')->nullable();
            $table->foreignId('issued_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('issued_by_name', 190)->nullable();
            $table->timestamp('responded_at')->nullable();
            $table->timestamps();

            $table->unique(['estimate_id', 'number']);
        });

        Schema::create('estimate_sections', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('estimate_version_id')->constrained('estimate_versions')->restrictOnDelete();
            $table->string('name', 190);
            $table->unsignedInteger('position');
            $table->timestamps();

            $table->index(['estimate_version_id', 'position']);
        });

        // Chaque ligne garde SON instantané (désignation, unité, quantité, prix) : une modification du catalogue ne
        // change jamais un devis existant (cahier des charges, 7.3).
        Schema::create('estimate_lines', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('estimate_section_id')->constrained('estimate_sections')->restrictOnDelete();
            $table->unsignedInteger('position');
            $table->string('code', 30)->nullable();
            $table->string('designation', 300);
            $table->string('unit', 10);
            $table->decimal('quantity', 14, 3);
            // Ariary entier par unité.
            $table->unsignedBigInteger('unit_price');
            $table->string('category', 20);
            $table->string('source', 10);
            // Ligne de métré d'origine : évite d'importer deux fois la même quantité.
            $table->foreignUuid('metre_line_id')->nullable()->constrained('metre_lines')->nullOnDelete();
            $table->foreignUuid('work_item_id')->nullable()->constrained('work_items')->nullOnDelete();
            // Raison pour laquelle la ligne doit être vérifiée : bloque la soumission tant qu'elle n'est pas levée.
            $table->string('flag', 300)->nullable();
            $table->timestamps();

            $table->index(['estimate_section_id', 'position']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('estimate_lines');
        Schema::dropIfExists('estimate_sections');
        Schema::dropIfExists('estimate_versions');
        Schema::dropIfExists('estimates');
    }
};
