<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class Supplier extends Model
{
    use HasFactory, HasUuids;

    /**
     * « active » et « is_demo » ne sont volontairement pas assignables en masse : un fournisseur
     * ne se désactive que par l'action dédiée.
     *
     * @var list<string>
     */
    protected $fillable = ['name', 'contact_name', 'phone', 'email', 'address', 'region', 'delivery_terms', 'products'];

    protected function casts(): array
    {
        return ['active' => 'boolean', 'is_demo' => 'boolean'];
    }

    protected static function booted(): void
    {
        // Jamais de suppression : on désactive (les prix déjà saisis gardent leur fournisseur).
        static::deleting(static fn (): bool => false);
    }
}
