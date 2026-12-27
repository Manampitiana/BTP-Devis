<?php

declare(strict_types=1);

namespace App\Http\Resources;

use App\Models\User;
use Illuminate\Http\Request;
use App\Support\LocalDate;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Forme attendue par le frontend (src/types/auth.ts) : champs en camelCase, identifiant en texte.
 * Jamais de mot de passe ni de jeton ici.
 *
 * @mixin User
 */
final class UserResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => (string) $this->id,
            'name' => $this->name,
            'email' => $this->email,
            'role' => $this->role->value,
            'active' => $this->active,
            'clientId' => $this->client_id,
            'isDemo' => $this->is_demo,
            'mustChangePassword' => $this->must_change_password,
            'createdAt' => LocalDate::of($this->created_at),
            'lastLoginAt' => $this->last_login_at?->toIso8601String(),
        ];
    }
}
