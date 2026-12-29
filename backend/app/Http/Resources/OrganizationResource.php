<?php

declare(strict_types=1);

namespace App\Http\Resources;

use App\Models\Organization;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Forme exacte d'Organization dans src/types/organization.ts. Les champs facultatifs sont absents (jamais null).
 *
 * @mixin Organization
 */
final class OrganizationResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'name' => $this->name,
            'address' => $this->address,
            'phone' => $this->when($this->phone !== null, $this->phone),
            'email' => $this->when($this->email !== null, $this->email),
            'nif' => $this->when($this->nif !== null, $this->nif),
            'stat' => $this->when($this->stat !== null, $this->stat),
            'footerNote' => $this->when($this->footer_note !== null, $this->footer_note),
            'paymentInstructions' => $this->when($this->payment_instructions !== null, $this->payment_instructions),
            'logo' => $this->when($this->logo !== null, $this->logo),
            'isDemo' => $this->is_demo,
        ];
    }
}
