<?php

declare(strict_types=1);

namespace App\Http\Resources;

use App\Models\Invoice;
use App\Support\LocalDate;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Forme exacte d'Invoice dans src/types/invoice.ts. Le statut affiché (payée, échue…) n'est pas stocké : le frontend
 * le déduit de baseStatus, de l'échéance et des paiements.
 *
 * @mixin Invoice
 */
final class InvoiceResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'number' => $this->number,
            'projectId' => $this->project_id,
            'estimateId' => $this->estimate_id,
            'estimateNumber' => $this->estimate_number,
            'estimateTitle' => $this->estimate_title,
            'versionId' => $this->estimate_version_id,
            'estimateTotal' => $this->estimate_total,
            'kind' => $this->kind->value,
            'label' => $this->label,
            'amount' => $this->amount,
            'issueDate' => $this->when($this->issue_date !== null, fn () => $this->issue_date->toDateString()),
            'dueDate' => $this->when($this->due_date !== null, fn () => $this->due_date->toDateString()),
            'notes' => $this->when($this->notes !== null, $this->notes),
            'baseStatus' => $this->base_status->value,
            'createdAt' => LocalDate::of($this->created_at),
            'createdBy' => $this->created_by_name,
            'isDemo' => $this->is_demo,
        ];
    }
}
