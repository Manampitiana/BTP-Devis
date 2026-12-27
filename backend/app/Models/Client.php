<?php

declare(strict_types=1);

namespace App\Models;

use App\Enums\Role;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class Client extends Model
{
    use HasFactory, HasUuids;

    /**
     * « archived » et « is_demo » ne sont volontairement pas assignables en masse :
     * une requête ne peut ni archiver ni se déclarer « démonstration » par ce biais.
     *
     * @var list<string>
     */
    protected $fillable = [
        'type', 'name', 'contact_name', 'phone', 'email',
        'billing_address', 'site_address', 'nif', 'stat',
    ];

    protected function casts(): array
    {
        return ['archived' => 'boolean', 'is_demo' => 'boolean'];
    }

    protected static function booted(): void
    {
        // Jamais de suppression (cahier des charges) : on archive.
        // Garde-fou applicatif ; en production, retirer aussi DELETE à l'utilisateur MySQL de l'application.
        static::deleting(static fn (): bool => false);
    }

    /**
     * Ce que l'utilisateur a le droit de voir. Un compte « client » ne voit que sa propre fiche :
     * c'est ici, côté serveur, que l'isolation est appliquée (CA-12). Les autres profils voient tout,
     * sous réserve de la policy.
     *
     * @param  Builder<Client>  $query
     * @return Builder<Client>
     */
    public function scopeVisibleTo(Builder $query, User $user): Builder
    {
        if ($user->role === Role::Client) {
            return $query->where('id', (string) $user->client_id);
        }

        return $query;
    }
}
