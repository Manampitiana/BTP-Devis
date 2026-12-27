<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Compteur des références P-AAAA-NNN : une ligne par année, verrouillée à chaque attribution
        // pour que deux créations simultanées n'obtiennent jamais le même numéro.
        Schema::create('project_sequences', function (Blueprint $table): void {
            $table->unsignedSmallInteger('year')->primary();
            $table->unsignedInteger('last_number')->default(0);
        });

        Schema::create('projects', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->string('reference', 20)->unique();
            $table->string('name', 190);
            $table->string('type', 30);
            $table->text('description')->nullable();
            // Un client n'est jamais supprimé (archivage) : on refuse plutôt que de laisser un projet orphelin.
            $table->foreignUuid('client_id')->constrained('clients')->restrictOnDelete();
            $table->string('site_address', 500);
            // Dates civiles (AAAA-MM-JJ) : pas d'heure, pas de fuseau.
            $table->date('planned_start')->nullable();
            $table->date('planned_end')->nullable();
            $table->date('actual_start')->nullable();
            $table->date('actual_end')->nullable();
            $table->decimal('surface_m2', 12, 3)->nullable();
            // Nombre de niveaux annoncé à la création ; les niveaux réels sont dans la table « levels ».
            $table->unsignedSmallInteger('levels_count')->nullable();
            $table->string('manager', 190)->nullable();
            $table->string('status', 20)->default('brouillon')->index();
            $table->boolean('is_demo')->default(false);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('projects');
        Schema::dropIfExists('project_sequences');
    }
};
