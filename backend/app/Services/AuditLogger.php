<?php

declare(strict_types=1);

namespace App\Services;

use App\Models\AuditEvent;
use App\Models\User;
use Illuminate\Support\Str;

final class AuditLogger
{
    public function record(
        string $action,
        string $label,
        ?string $target = null,
        ?User $actor = null,
        string $fallbackName = 'Système',
    ): AuditEvent {
        $actor ??= request()->user();
        $actor = $actor instanceof User ? $actor : null;

        return AuditEvent::query()->create([
            'user_id' => $actor?->id,
            'user_name' => $actor?->name ?? $fallbackName,
            'action' => $action,
            'label' => Str::limit($label, 500, ''),
            'target' => $target === null ? null : Str::limit($target, 255, ''),
            'ip_address' => request()->ip(),
            'created_at' => now(),
        ]);
    }
}
