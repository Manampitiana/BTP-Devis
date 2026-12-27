<?php

declare(strict_types=1);

namespace App\Models;

use App\Enums\Unit;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class LaborRate extends Model
{
    use HasFactory, HasUuids;

    /**
     * « active », « is_demo » et la date de dernière modification ne sont volontairement pas assignables
     * en masse : l'activation passe par l'action dédiée.
     *
     * @var list<string>
     */
    protected $fillable = ['name', 'unit', 'cost', 'price'];

    protected function casts(): array
    {
        return [
            'unit' => Unit::class,
            'cost' => 'integer',
            'price' => 'integer',
            'active' => 'boolean',
            'is_demo' => 'boolean',
            'last_changed_at' => 'datetime',
        ];
    }

    protected static function booted(): void
    {
        // Jamais de suppression : on désactive.
        static::deleting(static fn (): bool => false);
    }
}
