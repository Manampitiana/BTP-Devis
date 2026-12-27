<?php

declare(strict_types=1);

namespace App\Http\Resources;

use App\Models\EstimateLine;
use App\Models\EstimateSection;
use App\Models\EstimateVersion;
use App\Support\LocalDate;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Forme exacte d'EstimateVersion dans src/types/estimate.ts, plus « totals » : les totaux RECALCULÉS par le serveur
 * (le frontend les recalcule aussi pour l'aperçu ; ils doivent être identiques). Les sections doivent être chargées.
 *
 * @mixin EstimateVersion
 */
final class EstimateVersionResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'number' => $this->number,
            'status' => $this->status->value,
            'sections' => $this->sections->map(fn (EstimateSection $s): array => [
                'id' => $s->id,
                'name' => $s->name,
                'lines' => $s->lines->map(fn (EstimateLine $l): array => $this->line($l))->all(),
            ])->all(),
            'params' => $this->params(),
            'totals' => $this->totals(),
            'validUntil' => $this->when($this->valid_until !== null, fn () => $this->valid_until->toDateString()),
            'paymentTerms' => $this->when($this->payment_terms !== null, $this->payment_terms),
            'exclusions' => $this->when($this->exclusions !== null, $this->exclusions),
            'createdAt' => LocalDate::of($this->created_at),
            'createdBy' => $this->created_by_name,
            'issuedAt' => $this->when($this->issued_at !== null, fn () => LocalDate::of($this->issued_at)),
            'issuedBy' => $this->when($this->issued_by_name !== null, $this->issued_by_name),
            'respondedAt' => $this->when($this->responded_at !== null, fn () => LocalDate::of($this->responded_at)),
        ];
    }

    /**
     * Les champs facultatifs sont ABSENTS (jamais null) quand ils n'ont pas de valeur : c'est le contrat du type
     * EstimateLine (« code? », « flag? »…), et un null renvoyé au serveur à l'enregistrement ne doit pas changer de sens.
     *
     * @return array<string, mixed>
     */
    private function line(EstimateLine $l): array
    {
        $line = [
            'id' => $l->id,
            'designation' => $l->designation,
            'unit' => $l->unit->value,
            'quantity' => $l->quantity,
            'unitPrice' => $l->unit_price,
            'category' => $l->category->value,
            'source' => $l->source->value,
        ];
        foreach (['code' => $l->code, 'metreLineId' => $l->metre_line_id, 'workItemId' => $l->work_item_id, 'flag' => $l->flag] as $key => $value) {
            if ($value !== null) {
                $line[$key] = $value;
            }
        }

        return $line;
    }
}
