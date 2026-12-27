<?php

declare(strict_types=1);

namespace App\Models;

use App\Enums\CostCategory;
use App\Enums\ExpenseState;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;

/**
 * Dépense réelle d'un projet. Tout est posé par le serveur (auteur, date d'enregistrement). Retirée du suivi par
 * suppression logique : la ligne reste en base pour l'historique.
 */
class Expense extends Model
{
    use HasUuids;
    use SoftDeletes;

    /** @var list<string> */
    protected $fillable = [];

    protected function casts(): array
    {
        return [
            'amount' => 'integer',
            'category' => CostCategory::class,
            'date' => 'date',
            'state' => ExpenseState::class,
            'recorded_at' => 'datetime',
            'is_demo' => 'boolean',
        ];
    }

    /** @return BelongsTo<Project, $this> */
    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    /**
     * Dépenses des projets que l'utilisateur a le droit de voir.
     *
     * @param  Builder<Expense>  $query
     * @return Builder<Expense>
     */
    public function scopeVisibleTo(Builder $query, User $user): Builder
    {
        return $query->whereIn('project_id', Project::query()->visibleTo($user)->select('id'));
    }
}
