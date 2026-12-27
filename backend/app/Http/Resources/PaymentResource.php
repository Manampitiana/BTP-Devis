<?php

declare(strict_types=1);

namespace App\Http\Resources;

use App\Models\Payment;
use App\Support\LocalDate;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Forme exacte de Payment dans src/types/invoice.ts. Les champs facultatifs sont absents (jamais null).
 *
 * @mixin Payment
 */
final class PaymentResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'invoiceId' => $this->invoice_id,
            'amount' => $this->amount,
            'date' => $this->date->toDateString(),
            'method' => $this->method->value,
            'reference' => $this->when($this->reference !== null, $this->reference),
            'note' => $this->when($this->note !== null, $this->note),
            'status' => $this->status->value,
            'recordedBy' => $this->recorded_by_name,
            'recordedAt' => LocalDate::of($this->recorded_at),
        ];
    }
}
