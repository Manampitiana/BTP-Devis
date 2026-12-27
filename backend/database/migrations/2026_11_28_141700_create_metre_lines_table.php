<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('metre_lines', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('work_item_id')->constrained('work_items')->restrictOnDelete();
            // Pièce dont les dimensions ont servi au calcul. Une pièce utilisée ne peut plus être supprimée.
            $table->foreignUuid('room_id')->nullable()->constrained('rooms')->restrictOnDelete();
            $table->string('method', 20);
            // Valeurs saisies (longueur, largeur, hauteur ou quantité) : seulement celles utiles à la méthode.
            $table->json('inputs');
            // Instantané du calcul (valeur, unité, formule, paramètres, statut, manuel) : conservé tel quel,
            // il ne change pas si la pièce est modifiée ensuite (cahier des charges, 6.5).
            $table->json('result');
            // Quantité et unité recopiées hors du JSON pour les agrégats (quantitatif, devis).
            $table->decimal('quantity', 14, 3);
            $table->string('unit', 10);
            $table->string('status', 12)->index();
            $table->string('note', 500)->nullable();
            $table->foreignId('recorded_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('recorded_by_name', 190);
            $table->timestamp('recorded_at');
            $table->foreignId('validated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('validated_by_name', 190)->nullable();
            $table->timestamp('validated_at')->nullable();
            $table->timestamps();

            $table->index(['project_id', 'work_item_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('metre_lines');
    }
};
