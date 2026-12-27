<?php

declare(strict_types=1);

namespace App\Http\Requests;

use App\Enums\MaterialCategory;
use App\Enums\Unit;
use App\Models\User;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/**
 * Création (POST) et modification (PUT) d'un matériau. Mêmes règles que le formulaire du frontend
 * (src/features/materials/schema.ts) : si l'unité d'achat et l'unité d'usage diffèrent et qu'aucune
 * conversion universelle n'existe (t ↔ kg, m³ ↔ L), le facteur propre au produit est obligatoire.
 */
final class MaterialRequest extends FormRequest
{
    public function authorize(): bool
    {
        $user = $this->user();

        return $user instanceof User
            && $user->hasPermission($this->isMethod('POST') ? 'creer' : 'modifier', 'catalog');
    }

    /**
     * @return array<string, list<mixed>>
     */
    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'min:2', 'max:190'],
            'category' => ['required', Rule::enum(MaterialCategory::class)],
            'specification' => ['nullable', 'string', 'max:500'],
            'brand' => ['nullable', 'string', 'max:190'],
            'purchaseUnit' => ['required', Rule::enum(Unit::class)->only(Unit::materialUnits())],
            'useUnit' => ['required', Rule::enum(Unit::class)->only(Unit::materialUnits())],
            'conversions' => ['present', 'array', 'max:5'],
            'conversions.*.from' => ['required', Rule::enum(Unit::class)],
            'conversions.*.to' => ['required', Rule::enum(Unit::class)],
            'conversions.*.factor' => ['required', 'numeric', 'gt:0', 'max:1000000'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'name.required' => 'Saisissez le nom du matériau',
            'name.min' => 'Saisissez le nom du matériau',
            'category.required' => 'Choisissez une catégorie',
            'conversions.*.factor.required' => 'Indiquez le facteur de conversion',
            'conversions.*.factor.numeric' => 'Indiquez le facteur de conversion',
            'conversions.*.factor.gt' => 'Indiquez le facteur de conversion',
            'conversions.*.factor.max' => 'Facteur de conversion invalide',
        ];
    }

    public function withValidator(Validator $validator): void
    {
        $validator->after(function (Validator $validator): void {
            if ($validator->errors()->isNotEmpty()) {
                return;
            }
            $d = $this->validated();
            $purchase = Unit::from($d['purchaseUnit']);
            $use = Unit::from($d['useUnit']);

            $seen = [];
            foreach ($d['conversions'] as $i => $c) {
                $from = Unit::from($c['from']);
                $to = Unit::from($c['to']);
                if ($from === $to) {
                    $validator->errors()->add("conversions.{$i}.to", 'Les deux unités d’une conversion doivent être différentes');
                    continue;
                }
                $key = $from->value.'>'.$to->value;
                if (isset($seen[$key])) {
                    $validator->errors()->add('conversions', 'Conversion en double');
                }
                $seen[$key] = true;
            }

            $needed = $purchase !== $use && Unit::builtInFactor($purchase, $use) === null;
            if ($needed && ! isset($seen[$purchase->value.'>'.$use->value])) {
                $validator->errors()->add('conversions', 'Indiquez le facteur de conversion');
            }
        });
    }

    /**
     * @return array<string, mixed>
     */
    public function toData(): array
    {
        $v = $this->validated();

        return [
            'name' => $v['name'],
            'category' => $v['category'],
            'specification' => $v['specification'] ?? null,
            'brand' => $v['brand'] ?? null,
            'purchase_unit' => $v['purchaseUnit'],
            'use_unit' => $v['useUnit'],
            'conversions' => array_map(static fn (array $c): array => [
                'from' => $c['from'],
                'to' => $c['to'],
                'factor' => round((float) $c['factor'], 6),
            ], array_values($v['conversions'])),
        ];
    }
}
