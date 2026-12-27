<?php

declare(strict_types=1);

namespace App\Http\Requests;

use App\Enums\ProjectType;
use App\Models\Client;
use App\Models\Project;
use App\Models\User;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/**
 * Création (POST) et modification (PUT) d'un projet. Mêmes règles que le formulaire du frontend
 * (src/features/projects/schema.ts). Le statut, la référence et les dates réelles n'en font pas partie.
 */
final class ProjectRequest extends FormRequest
{
    public function authorize(): bool
    {
        $user = $this->user();

        return $user instanceof User
            && $user->hasPermission($this->isMethod('POST') ? 'creer' : 'modifier', 'projects');
    }

    /**
     * @return array<string, list<mixed>>
     */
    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'min:3', 'max:190'],
            'type' => ['required', Rule::enum(ProjectType::class)],
            // « bail » : un identifiant qui n'est pas un UUID n'interroge jamais la base.
            'clientId' => ['bail', 'required', 'uuid', Rule::exists('clients', 'id')],
            'description' => ['nullable', 'string', 'max:5000'],
            'siteAddress' => ['required', 'string', 'min:3', 'max:500'],
            'surfaceM2' => ['nullable', 'numeric', 'gt:0', 'max:100000'],
            'levels' => ['nullable', 'integer', 'min:1', 'max:50'],
            'plannedStart' => ['nullable', 'date_format:Y-m-d'],
            'plannedEnd' => ['nullable', 'date_format:Y-m-d'],
            'manager' => ['nullable', 'string', 'max:190'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'name.required' => 'Saisissez le nom du projet',
            'name.min' => 'Saisissez le nom du projet',
            'clientId.required' => 'Choisissez un client',
            'clientId.exists' => 'Ce client n’existe pas.',
            'siteAddress.required' => 'Saisissez l’adresse du chantier',
            'siteAddress.min' => 'Saisissez l’adresse du chantier',
            'surfaceM2.gt' => 'Surface invalide',
            'surfaceM2.max' => 'Surface invalide',
            'surfaceM2.numeric' => 'Surface invalide',
            'levels.integer' => 'Nombre de niveaux invalide',
            'levels.min' => 'Nombre de niveaux invalide',
            'levels.max' => 'Nombre de niveaux invalide',
            'plannedStart.date_format' => 'Date invalide',
            'plannedEnd.date_format' => 'Date invalide',
        ];
    }

    /**
     * Contrôles qui croisent plusieurs champs ou la base.
     */
    public function withValidator(Validator $validator): void
    {
        $validator->after(function (Validator $validator): void {
            $start = $this->input('plannedStart');
            $end = $this->input('plannedEnd');
            if (is_string($start) && is_string($end) && $start !== '' && $end !== '' && $end < $start) {
                $validator->errors()->add('plannedEnd', 'La fin ne peut pas précéder le début');
            }

            // Un client archivé ne reçoit pas de nouveau projet. Un projet existant peut rester
            // rattaché à un client archivé tant qu'on ne change pas de client.
            $clientId = $this->input('clientId');
            if (! is_string($clientId) || $validator->errors()->has('clientId')) {
                return;
            }
            $route = $this->route('project');
            $current = $this->isMethod('POST') || ! is_string($route) || ! Str::isUuid($route)
                ? null
                : Project::query()->find($route)?->client_id;
            if ($clientId !== $current && Client::query()->whereKey($clientId)->where('archived', true)->exists()) {
                $validator->errors()->add('clientId', 'Ce client est archivé : choisissez un client actif.');
            }
        });
    }

    /**
     * Données prêtes pour le modèle (snake_case).
     *
     * @return array<string, mixed>
     */
    public function toData(): array
    {
        $v = $this->validated();

        return [
            'name' => $v['name'],
            'type' => $v['type'],
            'client_id' => $v['clientId'],
            'description' => $v['description'] ?? null,
            'site_address' => $v['siteAddress'],
            'surface_m2' => isset($v['surfaceM2']) ? round((float) $v['surfaceM2'], 3) : null,
            'levels_count' => $v['levels'] ?? null,
            'planned_start' => $v['plannedStart'] ?? null,
            'planned_end' => $v['plannedEnd'] ?? null,
            'manager' => $v['manager'] ?? null,
        ];
    }
}
