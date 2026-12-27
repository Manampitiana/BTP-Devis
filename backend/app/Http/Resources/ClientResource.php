<?php

declare(strict_types=1);

namespace App\Http\Resources;

use App\Models\Client;
use Illuminate\Http\Request;
use App\Support\LocalDate;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Forme exacte de src/types/client.ts : champs en camelCase, champs facultatifs absents quand ils sont vides.
 *
 * @mixin Client
 */
final class ClientResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'type' => $this->type,
            'name' => $this->name,
            'contactName' => $this->when($this->contact_name !== null, $this->contact_name),
            'phone' => $this->when($this->phone !== null, $this->phone),
            'email' => $this->when($this->email !== null, $this->email),
            'billingAddress' => $this->billing_address,
            'siteAddress' => $this->when($this->site_address !== null, $this->site_address),
            'nif' => $this->when($this->nif !== null, $this->nif),
            'stat' => $this->when($this->stat !== null, $this->stat),
            'archived' => $this->archived,
            'isDemo' => $this->is_demo,
            'createdAt' => LocalDate::of($this->created_at),
        ];
    }
}
