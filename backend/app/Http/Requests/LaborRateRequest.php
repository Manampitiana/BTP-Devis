<?php

declare(strict_types=1);

namespace App\Http\Requests;

use App\Enums\Unit;
use App\Models\User;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * Création (POST) et modification (PUT) d'un tarif de main-d'œuvre. Mêmes règles que le formulaire du frontend
 * (src/features/labor/LaborFormModal.tsx) : le coût interne peut être 0 (inconnu), le prix de vente non.
 * Montants en Ariary entiers.
 */
final class LaborRateRequest extends FormRequest
{
    /** Unités d'un tarif de main-d'œuvre. */
    private const UNITS = [Unit::H, Unit::J, Unit::M, Unit::M2, Unit::M3, Unit::U, Unit::Forfait];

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
            'unit' => ['required', Rule::enum(Unit::class)->only(self::UNITS)],
            'cost' => ['required', 'integer', 'min:0', 'max:1000000000000'],
            'price' => ['required', 'integer', 'min:1', 'max:1000000000000'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'name.required' => 'Saisissez le métier ou la prestation',
            'name.min' => 'Saisissez le métier ou la prestation',
            'cost.required' => 'Coût requis (0 si inconnu)',
            'cost.integer' => 'Montant invalide',
            'cost.min' => 'Montant invalide',
            'cost.max' => 'Montant invalide',
            'price.required' => 'Prix de vente requis',
            'price.integer' => 'Montant invalide',
            'price.min' => 'Montant invalide',
            'price.max' => 'Montant invalide',
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function toData(): array
    {
        $v = $this->validated();

        return ['name' => $v['name'], 'unit' => $v['unit'], 'cost' => (int) $v['cost'], 'price' => (int) $v['price']];
    }
}
