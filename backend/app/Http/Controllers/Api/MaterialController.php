<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Enums\MaterialStatus;
use App\Http\Controllers\Controller;
use App\Http\Requests\MaterialRequest;
use App\Http\Requests\PriceRequest;
use App\Http\Resources\MaterialResource;
use App\Http\Resources\PriceEntryResource;
use App\Models\Material;
use App\Models\MaterialPrice;
use App\Models\RecipeComponent;
use App\Models\Supplier;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\Counter;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Matériaux et prix datés. Lecture : droit « consulter » le catalogue ; changement de statut :
 * « modifier » (middleware RequirePermission sur les routes) ; création, modification et ajout d'un
 * prix : voir les FormRequest.
 */
final class MaterialController extends Controller
{
    public function __construct(
        private readonly AuditLogger $audit,
        private readonly Counter $counter,
    ) {
    }

    public function index(Request $request): JsonResponse
    {
        $needle = trim((string) $request->query('search', ''));
        $category = $request->query('category');

        $materials = Material::query()
            ->with('prices')
            ->when(! $request->boolean('includeInactive'), fn (Builder $q) => $q->where('status', MaterialStatus::Actif->value))
            ->when(is_string($category) && $category !== '', fn (Builder $q) => $q->where('category', $category))
            ->when($needle !== '', function (Builder $q) use ($needle): void {
                // Recherche sans tenir compte de la casse ni des accents (collation utf8mb4_unicode_ci).
                $like = '%'.addcslashes($needle, '%_\\').'%';
                $q->where(fn (Builder $w) => $w
                    ->where('name', 'like', $like)
                    ->orWhere('reference', 'like', $like)
                    ->orWhere('brand', 'like', $like)
                    ->orWhere('specification', 'like', $like));
            })
            ->orderBy('name')
            ->get();

        return response()->json(['data' => $materials->map(fn (Material $m): array => $this->row($m, $request))->all()]);
    }

    public function show(Request $request, string $material): JsonResponse
    {
        return response()->json(['data' => $this->row($this->find($material), $request)]);
    }

    public function store(MaterialRequest $request): JsonResponse
    {
        $material = DB::transaction(function () use ($request): Material {
            $material = new Material();
            $material->fill($request->toData());
            $material->forceFill([
                'reference' => sprintf('MAT-%03d', $this->counter->next('materials')),
                'status' => MaterialStatus::Actif,
                'is_demo' => false,
            ])->save();

            return $material;
        });

        $this->audit->record('materiau.cree', 'Matériau '.$material->reference.' '.$material->name.' créé', $material->reference);

        return response()->json(['data' => (new MaterialResource($material->refresh()))->resolve($request)], 201);
    }

    public function update(MaterialRequest $request, string $material): JsonResponse
    {
        $found = $this->find($material);
        $data = $request->toData();

        // Les prix sont exprimés par unité d'achat : la changer après coup réinterpréterait tout l'historique
        // (un prix « par sac » deviendrait un prix « par kg »). Il faut créer un autre matériau.
        if ($data['purchase_unit'] !== $found->purchase_unit->value && $found->prices()->exists()) {
            throw ValidationException::withMessages([
                'purchaseUnit' => ['Ce matériau a déjà des prix : l’unité d’achat ne peut plus changer. Créez un nouveau matériau.'],
            ]);
        }

        // Les recettes expriment leurs quantités dans l'unité d'usage : la changer après coup réinterpréterait
        // toutes ces quantités (un « 1 » de sable en m³ deviendrait un « 1 » de sable en kg).
        if ($data['use_unit'] !== $found->use_unit->value && RecipeComponent::query()->where('material_id', $found->id)->exists()) {
            throw ValidationException::withMessages([
                'useUnit' => ['Ce matériau est utilisé dans des recettes : l’unité d’usage ne peut plus changer. Créez un nouveau matériau.'],
            ]);
        }

        $found->update($data);
        $this->audit->record('materiau.modifie', 'Matériau '.$found->reference.' '.$found->name.' modifié', $found->reference);

        return response()->json(['data' => (new MaterialResource($found->refresh()))->resolve($request)]);
    }

    public function setStatus(Request $request, string $material): JsonResponse
    {
        $data = $request->validate(['status' => ['required', Rule::enum(MaterialStatus::class)]]);
        $to = MaterialStatus::from($data['status']);

        $found = $this->find($material);
        $from = $found->status;
        $found->forceFill(['status' => $to])->save();

        if ($from !== $to) {
            $this->audit->record(
                'materiau.statut',
                'Matériau '.$found->reference.' : '.$from->value.' vers '.$to->value,
                $found->reference,
            );
        }

        return response()->json(['data' => (new MaterialResource($found->refresh()))->resolve($request)]);
    }

    /** Ajoute un prix : l'historique est conservé, rien n'est écrasé. */
    public function addPrice(PriceRequest $request, string $material): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $found = $this->find($material);
        $data = $request->validated();

        $price = new MaterialPrice();
        $price->forceFill([
            'material_id' => $found->id,
            'price' => (int) $data['price'],
            'effective_date' => $data['effectiveDate'],
            'supplier_id' => $data['supplierId'] ?? null,
            // Recopié depuis la fiche (jamais lu de la requête) : il reste lisible même si la fiche change.
            'supplier_name' => isset($data['supplierId']) ? Supplier::query()->whereKey($data['supplierId'])->value('name') : null,
            'region' => $data['region'],
            'source' => $data['source'],
            'source_note' => $data['sourceNote'] ?? null,
            'recorded_by' => $user->id,
            'recorded_by_name' => $user->name,
            'recorded_at' => now(),
        ])->save();

        $this->audit->record(
            'prix.ajoute',
            'Prix de '.$found->name.' : '.number_format($price->price, 0, ',', ' ').' Ar au '.$price->effective_date->toDateString(),
            $found->reference,
        );

        return response()->json(['data' => (new PriceEntryResource($price->refresh()))->resolve($request)], 201);
    }

    /**
     * @return array{material: array<string, mixed>, prices: array<int, array<string, mixed>>}
     */
    private function row(Material $material, Request $request): array
    {
        return [
            'material' => (new MaterialResource($material))->resolve($request),
            'prices' => PriceEntryResource::collection($material->prices)->resolve($request),
        ];
    }

    private function find(string $id): Material
    {
        abort_unless(Str::isUuid($id), 404);

        return Material::query()->with('prices')->findOrFail($id);
    }
}
