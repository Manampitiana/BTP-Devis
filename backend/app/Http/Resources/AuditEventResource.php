<?php

declare(strict_types=1);

namespace App\Http\Resources;

use App\Models\AuditEvent;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;
use Illuminate\Support\Carbon;

final class AuditEventResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            // Carbon::parse accepte une date déjà convertie comme un texte : ne dépend pas du cast du modèle.
            'at' => $this->created_at === null ? null : Carbon::parse($this->created_at)->toIso8601String(),
            'userId' => $this->when($this->user_id !== null, (string) $this->user_id),
            'userName' => $this->user_name,
            'action' => $this->action,
            'label' => $this->label,
            'target' => $this->when($this->target !== null, $this->target),
        ];
    }
}
