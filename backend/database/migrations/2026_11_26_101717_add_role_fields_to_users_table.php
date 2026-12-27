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
        Schema::table('users', function (Blueprint $table) {
            // Moindre privilège par défaut : un compte sans profil explicite est un « client ».
            $table->string('role', 20)->default('client')->after('password')->index();
            $table->boolean('active')->default(true)->after('role');
            // Seulement pour le profil « client » : le client dont il voit les documents.
            // Pas de clé étrangère pour l'instant : la table clients arrive à l'étape suivante.
            $table->uuid('client_id')->nullable()->after('active')->index();
            $table->boolean('is_demo')->default(false)->after('client_id');
            $table->timestamp('last_login_at')->nullable()->after('is_demo');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropIndex(['role']);
            $table->dropIndex(['client_id']);
            $table->dropColumn(['role', 'active', 'client_id', 'is_demo', 'last_login_at']);
        });
    }
};
