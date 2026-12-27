<?php

declare(strict_types=1);

namespace App\Http\Resources;

use App\Models\Expense;
use App\Support\LocalDate;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Forme exacte d'Expense dans src/types/expense.ts. Les champs facultatifs sont absents (jamais null).
 *
 * @mixin Expense
 */
final class ExpenseResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'projectId' => $this->project_id,
            'category' => $this->category->value,
            'lot' => $this->when($this->lot !== null, $this->lot),
            'label' => $this->label,
            'amount' => $this->amount,
            'date' => $this->date->toDateString(),
            'supplier' => $this->when($this->supplier !== null, $this->supplier),
            'reference' => $this->when($this->reference !== null, $this->reference),
            'state' => $this->state->value,
            'note' => $this->when($this->note !== null, $this->note),
            'recordedBy' => $this->recorded_by_name,
            'recordedAt' => LocalDate::of($this->recorded_at),
            'isDemo' => $this->is_demo,
        ];
    }
}
