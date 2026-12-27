<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Enums\RecipeStatus;
use App\Http\Controllers\Controller;
use App\Http\Requests\RecipeRequest;
use App\Http\Requests\WorkItemRequest;
use App\Http\Resources\WorkItemResource;
use App\Models\RecipeComponent;
use App\Models\User;
use App\Models\WorkItem;
use App\Services\AuditLogger;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Ouvrages et recettes. Lecture : « consulter » le catalogue ; duplication : « créer » ; activation : « modifier »
 * (middleware RequirePermission sur les routes) ; création, modification, recette : voir les FormRequest.
 *
 * Règles de la recette (cahier des charges : elle n'est utilisable que validée par une personne qualifiée) :
 *  - toute modification de la recette, ou du type d'unité de l'ouvrage, l'annule comme validée : elle repasse en brouillon ;
 *  - valider une recette, ou retirer sa validation, est une décision : droit « valider » le catalogue ;
 *  - une recette vide ne peut pas être validée.
 */
final class WorkItemController extends Controller
{
    public function __construct(private readonly AuditLogger $audit)
    {
    }

    public function index(Request $request): JsonResponse
    {
        $needle = trim((string) $request->query('search', ''));
        $categoryId = $request->query('categoryId');

        $items = WorkItem::query()
            ->with('components')
            ->when(! $request->boolean('includeInactive'), fn (Builder $q) => $q->where('active', true))
            ->when(is_string($categoryId) && Str::isUuid($categoryId), fn (Builder $q) => $q->where('category_id', $categoryId))
            ->when($needle !== '', function (Builder $q) use ($needle): void {
                // Recherche sans tenir compte de la casse ni des accents (collation utf8mb4_unicode_ci).
                $like = '%'.addcslashes($needle, '%_\\').'%';
                $q->where(fn (Builder $w) => $w->where('name', 'like', $like)->orWhere('code', 'like', $like));
            })
            ->orderBy('code')
            ->get();

        return response()->json(['data' => WorkItemResource::collection($items)->resolve($request)]);
    }

    public function show(Request $request, string $item): JsonResponse
    {
        return response()->json(['data' => $this->resource($this->find($item), $request)]);
    }

    public function store(WorkItemRequest $request): JsonResponse
    {
        $item = new WorkItem();
        $item->fill($request->toData());
        $item->forceFill(['recipe_status' => RecipeStatus::Brouillon, 'active' => true, 'is_demo' => false])->save();

        $this->audit->record('ouvrage.cree', 'Ouvrage '.$item->code.' '.$item->name.' créé', $item->code);

        return response()->json(['data' => $this->resource($item->refresh(), $request)], 201);
    }

    public function update(WorkItemRequest $request, string $item): JsonResponse
    {
        $found = $this->find($item);
        $data = $request->toData();

        // Une recette est exprimée « par unité d'ouvrage » : changer cette unité change le sens de toutes ses
        // quantités. Une recette qui a des composants doit alors être revérifiée.
        $unitChanged = $data['unit'] !== $found->unit->value && $found->components->isNotEmpty();

        DB::transaction(function () use ($found, $data, $unitChanged): void {
            $found->update($data);
            if ($unitChanged) {
                $this->resetRecipe($found);
            }
        });

        $this->audit->record('ouvrage.modifie', 'Ouvrage '.$found->code.' '.$found->name.' modifié', $found->code);
        if ($unitChanged) {
            $this->audit->record('recette.statut', 'Recette de '.$found->code.' : unité changée, retour en brouillon', $found->code);
        }

        return response()->json(['data' => $this->resource($found->refresh(), $request)]);
    }

    /** Copie l'ouvrage et sa recette ; la copie repart en brouillon, à revérifier. */
    public function duplicate(Request $request, string $item): JsonResponse
    {
        $source = $this->find($item);

        $copy = DB::transaction(function () use ($source): WorkItem {
            $copy = new WorkItem();
            $copy->fill([
                'code' => $this->copyCode($source->code),
                'name' => $source->name,
                'category_id' => $source->category_id,
                'unit' => $source->unit->value,
                'measure_method' => $source->measure_method,
                'structural' => $source->structural,
                'description' => $source->description,
            ]);
            $copy->forceFill(['recipe_status' => RecipeStatus::Brouillon, 'active' => true, 'is_demo' => false])->save();

            foreach ($source->components as $component) {
                $this->insertComponent($copy, $component->position, [
                    'material_id' => $component->material_id,
                    'quantity_per_unit' => $component->quantity_per_unit,
                    'loss_pct' => $component->loss_pct,
                    'technical_ref' => $component->technical_ref,
                ]);
            }

            return $copy;
        });

        $this->audit->record('ouvrage.duplique', 'Ouvrage '.$source->code.' copié vers '.$copy->code, $copy->code);

        return response()->json(['data' => $this->resource($copy->refresh(), $request)], 201);
    }

    public function setActive(Request $request, string $item): JsonResponse
    {
        $request->validate(['active' => ['required', 'boolean']]);
        $active = $request->boolean('active');

        $found = $this->find($item);
        $found->forceFill(['active' => $active])->save();
        $this->audit->record(
            $active ? 'ouvrage.active' : 'ouvrage.desactive',
            'Ouvrage '.$found->code.($active ? ' réactivé' : ' désactivé'),
            $found->code,
        );

        return response()->json(['data' => $this->resource($found->refresh(), $request)]);
    }

    /** Enregistre la recette d'un bloc : les composants sont remplacés, et la recette repasse en brouillon. */
    public function saveRecipe(RecipeRequest $request, string $item): JsonResponse
    {
        $this->find($item);
        $components = $request->toComponents();

        $found = DB::transaction(function () use ($item, $components): WorkItem {
            $found = WorkItem::query()->lockForUpdate()->findOrFail($item);

            RecipeComponent::query()->where('work_item_id', $found->id)->delete();
            foreach ($components as $position => $component) {
                $this->insertComponent($found, $position + 1, $component);
            }
            $this->resetRecipe($found);

            return $found;
        });

        $this->audit->record('recette.modifiee', 'Recette de '.$found->code.' enregistrée ('.count($components).' composants)', $found->code);

        return response()->json(['data' => $this->resource($found->refresh(), $request)]);
    }

    public function setRecipeStatus(Request $request, string $item): JsonResponse
    {
        $data = $request->validate(['status' => ['required', Rule::enum(RecipeStatus::class)]]);
        $to = RecipeStatus::from($data['status']);

        /** @var User $user */
        $user = $request->user();
        $found = $this->find($item);
        $from = $found->recipe_status;

        // Valider une recette, ou retirer sa validation à la main, est une décision humaine.
        if (($to === RecipeStatus::Validee || $from === RecipeStatus::Validee) && $to !== $from && ! $user->hasPermission('valider', 'catalog')) {
            abort(403, 'Seules les personnes autorisées peuvent valider une recette ou retirer sa validation.');
        }
        if ($to !== RecipeStatus::Validee && $to !== $from && ! $user->hasPermission('modifier', 'catalog')) {
            abort(403, 'Accès refusé : votre profil n’a pas le droit d’effectuer cette action.');
        }
        if ($to === RecipeStatus::Validee && $found->components->isEmpty()) {
            throw ValidationException::withMessages(['status' => ['Une recette vide ne peut pas être validée.']]);
        }

        if ($to !== $from) {
            $found->forceFill([
                'recipe_status' => $to,
                'validated_by' => $to === RecipeStatus::Validee ? $user->id : null,
                'validated_by_name' => $to === RecipeStatus::Validee ? $user->name : null,
                'validated_at' => $to === RecipeStatus::Validee ? now() : null,
            ])->save();

            $this->audit->record(
                'recette.statut',
                'Recette de '.$found->code.' : '.$from->value.' vers '.$to->value,
                $found->code,
            );
        }

        return response()->json(['data' => $this->resource($found->refresh(), $request)]);
    }

    /** Retour en brouillon : la validation précédente (qui, quand) est effacée. */
    private function resetRecipe(WorkItem $item): void
    {
        $item->forceFill([
            'recipe_status' => RecipeStatus::Brouillon,
            'validated_by' => null,
            'validated_by_name' => null,
            'validated_at' => null,
        ])->save();
    }

    /**
     * @param  array{material_id: string, quantity_per_unit: float, loss_pct: float, technical_ref: string|null}  $data
     */
    private function insertComponent(WorkItem $item, int $position, array $data): void
    {
        $component = new RecipeComponent();
        $component->forceFill($data + ['work_item_id' => $item->id, 'position' => $position])->save();
    }

    /** « GO-01 » devient « GO-01-2 », « GO-01-3 »... sans dépasser 12 caractères ni reprendre un code existant. */
    private function copyCode(string $code): string
    {
        $n = 2;
        do {
            $suffix = '-'.$n;
            $candidate = Str::substr($code, 0, 12 - strlen($suffix)).$suffix;
            $n++;
        } while (WorkItem::query()->where('code', $candidate)->exists());

        return $candidate;
    }

    /** @return array<string, mixed> */
    private function resource(WorkItem $item, Request $request): array
    {
        return (new WorkItemResource($item->load('components')))->resolve($request);
    }

    private function find(string $id): WorkItem
    {
        abort_unless(Str::isUuid($id), 404);

        return WorkItem::query()->with('components')->findOrFail($id);
    }
}
