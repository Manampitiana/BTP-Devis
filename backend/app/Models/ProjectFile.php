<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

/** Pièce jointe privée d'un projet (plan, photo, autre). Le fichier est sur le disque « local ». */
class ProjectFile extends Model
{
    use HasUuids;

    public const CATEGORIES = ['plan', 'photo', 'autre'];

    protected $guarded = ['*'];
}
