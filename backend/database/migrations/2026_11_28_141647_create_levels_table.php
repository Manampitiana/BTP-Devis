<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('levels', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->string('name', 100);
            // « position » plutôt que « order », mot réservé en SQL. Exposé sous le nom « order » par l'API.
            $table->unsignedSmallInteger('position');
            $table->timestamps();

            $table->unique(['project_id', 'position']);
        });

        Schema::create('rooms', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('level_id')->constrained('levels')->restrictOnDelete();
            $table->string('name', 100);
            // Mètres, trois décimales (règle des quantités).
            $table->decimal('length', 8, 3);
            $table->decimal('width', 8, 3);
            $table->decimal('height', 8, 3);
            // Ouvertures : [{id, label, width, height, quantity}]. Toujours lues avec la pièce, jamais seules.
            $table->json('openings');
            $table->string('source', 20);
            $table->string('source_note', 500)->nullable();
            $table->string('status', 20)->default('brouillon')->index();
            // Traçabilité : qui a saisi en dernier (nom conservé tel quel, même si le compte change), et quand.
            $table->foreignId('recorded_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('recorded_by_name', 190);
            $table->timestamp('recorded_at');
            // Validation humaine : qui, et quand.
            $table->foreignId('validated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('validated_at')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('rooms');
        Schema::dropIfExists('levels');
    }
};
