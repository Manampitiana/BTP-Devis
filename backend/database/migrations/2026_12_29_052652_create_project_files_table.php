<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('project_files', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->string('name', 190);
            $table->string('category', 20);
            $table->string('mime', 60);
            $table->unsignedBigInteger('size');
            // Chemin sur le disque privé (storage/app/private), jamais exposé à l'interface.
            $table->string('path', 255);
            $table->string('uploaded_by', 190);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('project_files');
    }
};
