<?php

declare(strict_types=1);

namespace App\Models;

use App\Enums\ProjectStatus;
use App\Enums\ProjectType;
use App\Enums\Role;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Project extends Model
{
    use HasFactory, HasUuids;

    /**
     * La référence, le statut, les dates réelles et « is_demo » ne sont volontairement pas assignables
     * en masse : la référence est attribuée par le serveur, le statut et les dates réelles ne changent
     * que par l'action « changer le statut ».
     *
     * @var list<string>
     */
    protected $fillable = [
        'name', 'type', 'description', 'client_id', 'site_address',
        'planned_start', 'planned_end', 'surface_m2', 'levels_count', 'manager',
    ];

    protected function casts(): array
    {
        return [
            'type' => ProjectType::class,
            'status' => ProjectStatus::class,
            'planned_start' => 'date',
            'planned_end' => 'date',
            'actual_start' => 'date',
            'actual_end' => 'date',
            'surface_m2' => 'float',
            'levels_count' => 'integer',
            'is_demo' => 'boolean',
        ];
    }

    protected static function booted(): void
    {
        // Jamais de suppression (cahier des charges) : on archive.
        static::deleting(static fn (): bool => false);
    }

    /** @return BelongsTo<Client, $this> */
    public function client(): BelongsTo
    {
        return $this->belongsTo(Client::class);
    }

    /** @return HasMany<Level, $this> */
    public function levels(): HasMany
    {
        return $this->hasMany(Level::class);
    }

    /** @return HasMany<Room, $this> */
    public function rooms(): HasMany
    {
        return $this->hasMany(Room::class);
    }

    /**
     * Ce que l'utilisateur a le droit de voir. Un compte « client » ne voit que les projets de son client :
     * l'isolation est appliquée ici, côté serveur (CA-12).
     *
     * @param  Builder<Project>  $query
     * @return Builder<Project>
     */
    public function scopeVisibleTo(Builder $query, User $user): Builder
    {
        if ($user->role === Role::Client) {
            return $query->where('client_id', (string) $user->client_id);
        }

        return $query;
    }
}
