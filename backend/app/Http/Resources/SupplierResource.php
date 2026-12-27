<?php

declare(strict_types=1);

namespace App\Http\Resources;

use App\Models\Supplier;
use App\Support\LocalDate;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Forme exacte de src/types/supplier.ts : champs facultatifs absents quand ils sont vides.
 *
 * @mixin Supplier
 */
final class SupplierResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'contactName' => $this->when($this->contact_name !== null, $this->contact_name),
            'phone' => $this->when($this->phone !== null, $this->phone),
            'email' => $this->when($this->email !== null, $this->email),
            'address' => $this->when($this->address !== null, $this->address),
            'region' => $this->when($this->region !== null, $this->region),
            'deliveryTerms' => $this->when($this->delivery_terms !== null, $this->delivery_terms),
            'products' => $this->when($this->products !== null, $this->products),
            'active' => $this->active,
            'isDemo' => $this->is_demo,
            'createdAt' => LocalDate::of($this->created_at),
        ];
    }
}
