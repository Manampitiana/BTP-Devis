<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('expenses', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->string('category', 20);
            // Nom du lot du devis auquel la dépense se rattache. Texte libre : un nom inconnu compte « Hors lot ».
            $table->string('lot', 190)->nullable();
            $table->string('label', 190);
            // Ariary entier.
            $table->unsignedBigInteger('amount');
            $table->date('date');
            $table->string('supplier', 190)->nullable();
            // Numéro de la facture ou du bon de commande du fournisseur.
            $table->string('reference', 100)->nullable();
            // engage : commande, pas encore payée ; depense : argent sorti.
            $table->string('state', 10)->index();
            $table->text('note')->nullable();
            // Dernier auteur de l'écriture (mis à jour à chaque modification ; l'historique est dans le journal d'audit).
            $table->foreignId('recorded_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('recorded_by_name', 190);
            $table->timestamp('recorded_at');
            $table->boolean('is_demo')->default(false);
            $table->timestamps();
            // Suppression logique (cahier des charges, 10.2) : une dépense retirée du suivi reste dans l'historique.
            $table->softDeletes();

            $table->index(['project_id', 'date']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('expenses');
    }
};
