<?php

declare(strict_types=1);

namespace App\Models;

use App\Enums\EstimateStatus;
use App\Support\Estimate\SubmissionCheck;
use App\Support\Estimate\Totals;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use LogicException;

/**
 * Version d'un devis. Statut, auteur, dates et totaux d'émission sont posés par le serveur. Garde-fou : le contenu
 * financier (taux, validité, conditions) d'une version figée ne se modifie pas.
 */
class EstimateVersion extends Model
{
    use HasUuids;

    /** Champs qui constituent le contenu financier d'une version. */
    private const CONTENT = ['overhead_pct', 'discount_pct', 'tax_pct', 'valid_until', 'payment_terms', 'exclusions'];

    /** @var list<string> */
    protected $fillable = [];

    protected function casts(): array
    {
        return [
            'number' => 'integer',
            'status' => EstimateStatus::class,
            'overhead_pct' => 'float',
            'discount_pct' => 'float',
            'tax_pct' => 'float',
            'valid_until' => 'date',
            'issued_totals' => 'array',
            'issued_at' => 'datetime',
            'responded_at' => 'datetime',
        ];
    }

    protected static function booted(): void
    {
        static::updating(static function (self $version): void {
            $was = $version->getOriginal('status');
            $was = $was instanceof EstimateStatus ? $was : EstimateStatus::from((string) $was);
            if (! $was->isEditable() && $version->isDirty(self::CONTENT)) {
                throw new LogicException('Version figée : création d’une nouvelle version requise.');
            }
        });
    }

    /** @return BelongsTo<Estimate, $this> */
    public function estimate(): BelongsTo
    {
        return $this->belongsTo(Estimate::class);
    }

    /**
     * @return HasMany<EstimateSection, $this>
     */
    public function sections(): HasMany
    {
        return $this->hasMany(EstimateSection::class, 'estimate_version_id')->orderBy('position');
    }

    /** @return array{overheadPct: float, discountPct: float, taxPct: float} */
    public function params(): array
    {
        return ['overheadPct' => $this->overhead_pct, 'discountPct' => $this->discount_pct, 'taxPct' => $this->tax_pct];
    }

    /**
     * Lignes à plat (sections chargées), au format attendu par Totals et SubmissionCheck.
     *
     * @return list<array{category: string, quantity: float, unitPrice: int, designation: string, flag: ?string}>
     */
    public function lineRows(): array
    {
        $rows = [];
        foreach ($this->sections as $section) {
            foreach ($section->lines as $line) {
                $rows[] = [
                    'category' => $line->category->value,
                    'quantity' => $line->quantity,
                    'unitPrice' => $line->unit_price,
                    'designation' => $line->designation,
                    'flag' => $line->flag,
                ];
            }
        }

        return $rows;
    }

    /** Totaux recalculés par le serveur à partir des lignes (jamais lus d'une requête). */
    public function totals(): array
    {
        return Totals::compute($this->lineRows(), $this->params());
    }

    /**
     * Ce qui empêche de soumettre ou d'émettre la version (liste vide : prête).
     *
     * @return list<string>
     */
    public function submissionProblems(string $today): array
    {
        return SubmissionCheck::problems($this->lineRows(), $this->params(), $this->valid_until?->toDateString(), $today);
    }
}
