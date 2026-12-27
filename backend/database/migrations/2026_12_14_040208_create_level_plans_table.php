<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Le plan d'un niveau : UN document (murs, ouvertures, pièces en millimètres) et son numéro de révision courant.
        Schema::create('level_plans', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            // Le plan fait partie du niveau : il disparaît avec lui (un niveau ne se supprime que s'il n'a plus de pièces).
            $table->foreignUuid('level_id')->unique()->constrained('levels')->cascadeOnDelete();
            // Révision courante : verrou optimiste. Un enregistrement doit citer la révision qu'il a lue.
            $table->unsignedInteger('revision');
            $table->json('document');
            $table->foreignId('updated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('updated_by_name', 190);
            $table->timestamps();
        });

        // Historique : une ligne par enregistrement (cahier des charges, 5.4 : historique des changements).
        Schema::create('level_plan_revisions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('level_plan_id')->constrained('level_plans')->cascadeOnDelete();
            $table->unsignedInteger('revision');
            $table->json('document');
            $table->foreignId('saved_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('saved_by_name', 190);
            $table->string('note', 190)->nullable();
            $table->timestamp('saved_at');

            $table->unique(['level_plan_id', 'revision']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('level_plan_revisions');
        Schema::dropIfExists('level_plans');
    }
};
