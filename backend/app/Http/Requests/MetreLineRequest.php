<?php

declare(strict_types=1);

namespace App\Http\Requests;

use App\Enums\MeasurementStatus;
use App\Enums\MetreMethod;
use App\Models\User;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * Création (POST) et modification (PUT) d'une ligne de métré. Seule la SAISIE est lue : le résultat du calcul
 * n'est jamais accepté de la requête, le serveur le recalcule (App\Support\Metre\MetreCalculator).
 */
final class MetreLineRequest extends FormRequest
{
    public function authorize(): bool
    {
        $user = $this->user();

        return $user instanceof User
            && $user->hasPermission($this->isMethod('POST') ? 'creer' : 'modifier', 'metre');
    }

    /**
     * @return array<string, list<mixed>>
     */
    public function rules(): array
    {
        return [
            // « bail » : un identifiant qui n'est pas un UUID n'interroge jamais la base.
            'workItemId' => ['bail', 'required', 'uuid', Rule::exists('work_items', 'id')],
            'method' => ['required', Rule::enum(MetreMethod::class)],
            'roomId' => ['bail', 'nullable', 'uuid', Rule::exists('rooms', 'id')],
            'inputs' => ['nullable', 'array'],
            'inputs.length' => ['nullable', 'numeric'],
            'inputs.width' => ['nullable', 'numeric'],
            'inputs.height' => ['nullable', 'numeric'],
            'inputs.value' => ['nullable', 'numeric'],
            'note' => ['nullable', 'string', 'max:500'],
            'status' => ['required', Rule::enum(MeasurementStatus::class)],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'workItemId.required' => 'Choisissez un ouvrage',
            'workItemId.exists' => 'Cet ouvrage n’existe pas.',
            'roomId.exists' => 'Cette pièce n’existe pas.',
            'inputs.length.numeric' => 'Dimension invalide',
            'inputs.width.numeric' => 'Dimension invalide',
            'inputs.height.numeric' => 'Dimension invalide',
            'inputs.value.numeric' => 'Quantité invalide',
        ];
    }

    /**
     * Saisie utile à la méthode : les champs étrangers sont écartés.
     *
     * @return array<string, float>
     */
    public function inputs(): array
    {
        $method = MetreMethod::from($this->validated()['method']);
        $given = $this->validated()['inputs'] ?? [];

        $kept = [];
        foreach ($method->fields() as $field) {
            if (isset($given[$field])) {
                $kept[$field] = (float) $given[$field];
            }
        }

        return $kept;
    }
}
