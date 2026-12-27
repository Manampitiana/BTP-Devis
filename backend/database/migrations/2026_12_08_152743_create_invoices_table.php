<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('invoices', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            // F-AAAA-NNN, attribué par le serveur (table counters, ligne verrouillée dans la transaction).
            $table->string('number', 20)->unique();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            // Devis accepté facturé et sa version acceptée (figée) ; références recopiées au moment de la facture.
            $table->foreignUuid('estimate_id')->constrained('estimates')->restrictOnDelete();
            $table->foreignUuid('estimate_version_id')->constrained('estimate_versions')->restrictOnDelete();
            $table->string('estimate_number', 20);
            $table->string('estimate_title', 190);
            // Total de la version acceptée au moment de la facture (Ariary entier) : plafond de ce qu'on peut facturer.
            $table->unsignedBigInteger('estimate_total');
            $table->string('kind', 15);
            $table->string('label', 190);
            // Montant à payer, Ariary entier. La ventilation des taxes reste à définir avec un professionnel.
            $table->unsignedBigInteger('amount');
            $table->date('issue_date')->nullable();
            $table->date('due_date')->nullable();
            $table->text('notes')->nullable();
            // brouillon, emise, annulee. Payée, partiellement payée et échue se déduisent : jamais stockées.
            $table->string('base_status', 10)->default('brouillon')->index();
            $table->boolean('is_demo')->default(false);
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('created_by_name', 190);
            $table->timestamps();

            $table->index('estimate_id');
        });

        Schema::create('payments', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('invoice_id')->constrained('invoices')->restrictOnDelete();
            // Ariary entier, jamais modifié : corriger = rejeter ou rembourser, puis enregistrer un nouveau paiement.
            $table->unsignedBigInteger('amount');
            $table->date('date');
            $table->string('method', 15);
            $table->string('reference', 100)->nullable();
            $table->string('note', 500)->nullable();
            $table->string('status', 12)->index();
            $table->foreignId('recorded_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('recorded_by_name', 190);
            $table->timestamp('recorded_at');
            $table->timestamps();

            $table->index(['invoice_id', 'date']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('payments');
        Schema::dropIfExists('invoices');
    }
};
