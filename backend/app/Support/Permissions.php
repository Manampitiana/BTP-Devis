<?php

declare(strict_types=1);

namespace App\Support;

use App\Enums\Role;

final class Permissions
{
    public const ACTIONS = [
        'consulter',
        'creer',
        'modifier',
        'supprimer',
        'valider',
        'exporter',
        'publier',
        'administrer'
    ];
    public const RESOURCES = [
        'clients',
        'projects',
        'metre',
        'catalog',
        'estimates',
        'invoices',
        'payments',
        'expenses',
        'reports',
        'settings',
        'users',
        'audit',
    ];

    public static function matrix(): array
    {
        return [
            Role::Admin->value => array_fill_keys(self::RESOURCES, self::ACTIONS),
            Role::Responsable->value => [
                'clients' => ['consulter', 'creer', 'modifier', 'exporter'],
                'projects' => ['consulter', 'creer', 'modifier', 'valider', 'exporter'],
                'metre' => ['consulter', 'creer', 'modifier', 'valider', 'exporter'],
                'catalog' => ['consulter', 'creer', 'modifier'],
                'estimates' => ['consulter', 'creer', 'modifier', 'valider', 'exporter', 'publier'],
                'invoices' => ['consulter', 'exporter'],
                'payments' => ['consulter'],
                'expenses' => ['consulter', 'creer', 'modifier', 'exporter'],
                'reports' => ['consulter', 'exporter'],
            ],
            Role::Metreur->value => [
                'clients' => ['consulter'],
                'projects' => ['consulter', 'modifier'],
                'metre' => ['consulter', 'creer', 'modifier'],
                'catalog' => ['consulter'],
                'estimates' => ['consulter', 'creer', 'modifier'],
            ],
            Role::Commercial->value => [
                'clients' => ['consulter', 'creer', 'modifier', 'exporter'],
                'projects' => ['consulter'],
                'metre' => ['consulter'],
                'catalog' => ['consulter'],
                'estimates' => ['consulter', 'creer', 'modifier', 'exporter', 'publier'],
                'invoices' => ['consulter'],
                'reports' => ['consulter'],
            ],
            Role::Comptable->value => [
                'clients' => ['consulter'],
                'projects' => ['consulter'],
                'catalog' => ['consulter'],
                'estimates' => ['consulter', 'exporter'],
                'invoices' => ['consulter', 'creer', 'modifier', 'valider', 'exporter'],
                'payments' => ['consulter', 'creer', 'modifier', 'valider', 'exporter'],
                'expenses' => ['consulter', 'creer', 'modifier', 'exporter'],
                'reports' => ['consulter', 'exporter'],
            ],
            Role::Magasinier->value => [
                'catalog' => ['consulter', 'modifier'],
            ],
            Role::Client->value => [
                'projects' => ['consulter'],
                'estimates' => ['consulter', 'exporter'],
                'invoices' => ['consulter', 'exporter'],
                'payments' => ['consulter'],
            ],
        ];
    }
    public static function can(Role $role, string $action, string $resource): bool
    {
        return in_array($action, self::matrix()[$role->value][$resource] ?? [], true);
    }
}
