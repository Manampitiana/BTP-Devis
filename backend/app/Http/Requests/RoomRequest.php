<?php

declare(strict_types=1);

namespace App\Http\Requests;

use App\Enums\MeasurementStatus;
use App\Enums\MeasureSource;
use App\Models\User;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/**
 * Création et modification d'une pièce. Mêmes bornes que le formulaire du frontend
 * (src/features/rooms/schema.ts). Dimensions en mètres, arrondies à trois décimales.
 * L'appartenance du niveau au projet est vérifiée dans le contrôleur (une fois le projet retrouvé).
 */
final class RoomRequest extends FormRequest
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
            'name' => ['required', 'string', 'min:2', 'max:100'],
            'levelId' => ['required', 'uuid'],
            'length' => ['required', 'numeric', 'gt:0', 'max:200'],
            'width' => ['required', 'numeric', 'gt:0', 'max:200'],
            'height' => ['required', 'numeric', 'gt:0', 'max:20'],
            'openings' => ['present', 'array', 'max:50'],
            'openings.*.id' => ['nullable', 'string', 'max:64'],
            'openings.*.label' => ['nullable', 'string', 'max:100'],
            'openings.*.width' => ['required', 'numeric', 'gt:0', 'max:20'],
            'openings.*.height' => ['required', 'numeric', 'gt:0', 'max:10'],
            'openings.*.quantity' => ['required', 'integer', 'min:1', 'max:99'],
            'source' => ['required', Rule::enum(MeasureSource::class)],
            'sourceNote' => ['nullable', 'string', 'max:500'],
            'status' => ['required', Rule::enum(MeasurementStatus::class)],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        $messages = [
            'name.required' => 'Saisissez le nom de la pièce',
            'name.min' => 'Saisissez le nom de la pièce',
            'levelId.required' => 'Choisissez un niveau',
        ];

        // Une même formulation pour toutes les règles numériques d'un champ.
        $numeric = [
            'length' => 'Longueur invalide',
            'width' => 'Largeur invalide',
            'height' => 'Hauteur invalide',
            'openings.*.width' => 'Largeur d’ouverture invalide',
            'openings.*.height' => 'Hauteur d’ouverture invalide',
            'openings.*.quantity' => 'Quantité d’ouverture invalide',
        ];
        foreach ($numeric as $field => $text) {
            foreach (['required', 'numeric', 'integer', 'gt', 'min', 'max'] as $rule) {
                $messages["{$field}.{$rule}"] = $text;
            }
        }

        return $messages;
    }

    /**
     * Les ouvertures ne peuvent pas dépasser la surface des murs (même règle que le formulaire).
     *
     */
    public function withValidator(Validator $validator): void
    {
        $validator->after(function (Validator $validator): void {
                if ($validator->errors()->isNotEmpty()) {
                    return;
                }
                $d = $this->validated();
                $opened = 0.0;
                foreach ($d['openings'] as $o) {
                    $opened += (float) $o['width'] * (float) $o['height'] * (int) $o['quantity'];
                }
                $walls = 2 * ((float) $d['length'] + (float) $d['width']) * (float) $d['height'];
                if (round($opened, 3) > round($walls, 3)) {
                    $validator->errors()->add('openings', 'Les ouvertures dépassent la surface des murs');
                }
        });
    }

    /**
     * Données prêtes pour le modèle (snake_case) ; chaque ouverture reçoit un identifiant si elle n'en a pas.
     *
     * @return array<string, mixed>
     */
    public function toData(): array
    {
        $v = $this->validated();

        $openings = array_map(static fn (array $o): array => [
            'id' => ($o['id'] ?? null) !== null && $o['id'] !== '' ? (string) $o['id'] : (string) Str::uuid(),
            'label' => ($o['label'] ?? null) !== null && $o['label'] !== '' ? (string) $o['label'] : 'Ouverture',
            'width' => round((float) $o['width'], 3),
            'height' => round((float) $o['height'], 3),
            'quantity' => (int) $o['quantity'],
        ], array_values($v['openings']));

        return [
            'name' => $v['name'],
            'level_id' => $v['levelId'],
            'length' => round((float) $v['length'], 3),
            'width' => round((float) $v['width'], 3),
            'height' => round((float) $v['height'], 3),
            'openings' => $openings,
            'source' => $v['source'],
            'source_note' => $v['sourceNote'] ?? null,
            'status' => MeasurementStatus::from($v['status']),
        ];
    }
}
