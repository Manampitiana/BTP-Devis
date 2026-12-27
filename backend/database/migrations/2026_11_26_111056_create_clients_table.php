<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::create('clients', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('type', 20);
            // Nom complet (particulier) ou raison sociale (entreprise).
            $table->string('name', 190)->index();
            $table->string('contact_name', 190)->nullable();
            $table->string('phone', 40)->nullable();
            $table->string('email', 190)->nullable();
            $table->string('billing_address', 500);
            // Adresse du chantier, si différente de l'adresse de facturation.
            $table->string('site_address', 500)->nullable();
            // Informations légales : facultatives.
            $table->string('nif', 50)->nullable();
            $table->string('stat', 50)->nullable();
            // Archivé plutôt que supprimé : les documents liés restent consultables.
            $table->boolean('archived')->default(false)->index();
            $table->boolean('is_demo')->default(false);
            $table->timestamps();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('clients');
    }
};
