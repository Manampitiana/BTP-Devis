<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Justificatifs de dépenses et preuves de paiement.
        Schema::create('attachments', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->string('owner_type', 10);
            $table->uuid('owner_id');
            $table->string('name', 190);
            $table->unsignedBigInteger('size');
            $table->string('path', 255);
            $table->string('uploaded_by', 190);
            $table->timestamps();
            $table->index(['owner_type', 'owner_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('attachments');
    }
};
