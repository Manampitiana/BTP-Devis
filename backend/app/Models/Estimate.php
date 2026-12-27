<?php

declare(strict_types=1);

namespace App\Models;

use App\Enums\EstimateStatus;
use App\Enums\Role;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Un devis (numéro unique D-AAAA-NNN) et ses versions. Jamais supprimé : on annule une version. */
class Estimate extends Model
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

    /** @return BelongsTo<Project, $this> */
    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    /**
     * Versions par ordre croissant : la dernière est la version courante.
     *
     * @return HasMany<EstimateVersion, $this>
     */
    public function versions(): HasMany
    {
        return $this->hasMany(EstimateVersion::class)->orderBy('number');
    }

    /**
     * Ce que l'utilisateur a le droit de voir. Un compte « client » ne voit que les devis des projets de SON client,
     * et seulement s'ils ont au moins une version déjà émise : l'isolation est appliquée ici, côté serveur (CA-12).
     *
     * @param  Builder<Estimate>  $query
     * @return Builder<Estimate>
     */
    public function scopeVisibleTo(Builder $query, User $user): Builder
    {
        $query->whereIn('project_id', Project::query()->visibleTo($user)->select('id'));

        if ($user->role === Role::Client) {
            $query->whereHas('versions', static fn (Builder $v) => $v->whereIn('status', EstimateStatus::issuedValues()));
        }

        return $query;
    }

    /**
     * Charge les versions avec leur contenu. Un compte « client » ne reçoit jamais un brouillon ni une version en
     * cours de validation.
     *
     * @param  Builder<Estimate>  $query
     * @return Builder<Estimate>
     */
    public function scopeWithContentFor(Builder $query, User $user): Builder
    {
        return $query->with(['versions' => static function ($versions) use ($user): void {
            if ($user->role === Role::Client) {
                $versions->whereIn('status', EstimateStatus::issuedValues());
            }
            $versions->with('sections.lines');
        }]);
    }
}
