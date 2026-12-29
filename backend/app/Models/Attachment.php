<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

/** Justificatif d'une dépense ou preuve d'un paiement, sur le disque privé. */
class Attachment extends Model
{
    use HasUuids;

    protected $guarded = ['*'];
}
