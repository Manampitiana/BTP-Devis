<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Override;

class AuditEvent extends Model
{
    use HasUuids;

    public $timestamps = false;

    protected $fillable = ['user_id', 'user_name', 'action', 'label', 'target', 'ip_address', 'created_at'];

    #[Override]
    protected function casts(): array
    {
        return ['created_at' => 'datetime'];
    }
    #[Override]
    protected static function booted(): void
    {
        static::updating(static fn (): bool => false);
        static::deleting(static fn (): bool => false);
    }
}
