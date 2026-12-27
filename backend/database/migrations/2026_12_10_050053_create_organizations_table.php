<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Profil de l'entreprise : UNE seule ligne (le mode multi-entreprise reste une décision à confirmer, cahier 20).
        Schema::create('organizations', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            // Toujours 1 : l'index unique garantit qu'il ne peut exister qu'une ligne, même sous requêtes simultanées.
            $table->unsignedTinyInteger('singleton')->default(1)->unique();
            $table->string('name', 190);
            $table->string('address', 255);
            $table->string('phone', 50)->nullable();
            $table->string('email', 190)->nullable();
            // Informations légales : facultatives, à renseigner seulement si nécessaires aux documents.
            $table->string('nif', 50)->nullable();
            $table->string('stat', 50)->nullable();
            $table->string('footer_note', 1000)->nullable();
            // Vrai tant que l'entreprise n'a pas renseigné son profil.
            $table->boolean('is_demo')->default(true);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('organizations');
    }
};
