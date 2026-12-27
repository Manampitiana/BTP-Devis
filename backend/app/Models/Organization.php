<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\UniqueConstraintViolationException;

/**
 * Profil de l'entreprise (en-tête et pied des documents). Une seule ligne ; tant que l'entreprise ne l'a pas
 * renseigné, le profil de démonstration (fictif) est créé à la première lecture et marqué « is_demo ».
 */
class Organization extends Model
{
    use HasUuids;

    /** @var list<string> */
    protected $fillable = [];

    protected function casts(): array
    {
        return ['is_demo' => 'boolean'];
    }

    protected static function booted(): void
    {
        static::deleting(static fn (): bool => false);
    }

    /** Le profil de l'entreprise, créé avec les valeurs de démonstration s'il n'existe pas encore. */
    public static function current(): self
    {
        $defaults = [
            'name' => 'Entreprise démo BTP',
            'address' => 'Lot 000, Antananarivo',
            'phone' => '+261 20 00 000 00',
            'email' => 'contact@exemple.mg',
            'is_demo' => true,
        ];

        try {
            $found = self::query()->first();
            if ($found !== null) {
                return $found;
            }
            $created = new self();
            $created->forceFill(['singleton' => 1] + $defaults)->save();

            return $created;
        } catch (UniqueConstraintViolationException) {
            // Deux premières lectures simultanées : l'autre a créé la ligne, on la relit.
            return self::query()->firstOrFail();
        }
    }
}
