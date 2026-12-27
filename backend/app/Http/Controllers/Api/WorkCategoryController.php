<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\WorkCategoryRequest;
use App\Http\Resources\WorkCategoryResource;
use App\Models\WorkCategory;
use App\Services\AuditLogger;
use App\Services\Counter;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Lots de travaux. Lecture : droit « consulter » le catalogue ; désactivation : « modifier »
 * (middleware RequirePermission sur les routes) ; création et modification : voir WorkCategoryRequest.
 */
final class WorkCategoryController extends Controller
{
    public function __construct(
        private readonly AuditLogger $audit,
        private readonly Counter $counter,
    ) {
    }

    /** Tous les lots, désactivés compris (le frontend s'en sert pour nommer les ouvrages existants). */
    public function index(Request $request): JsonResponse
    {
        $categories = WorkCategory::query()->orderBy('position')->get();

        return response()->json(['data' => WorkCategoryResource::collection($categories)->resolve($request)]);
    }

    public function store(WorkCategoryRequest $request): JsonResponse
    {
        $category = DB::transaction(function () use ($request): WorkCategory {
            $category = new WorkCategory();
            $category->fill($request->toData());
            $category->forceFill([
                'position' => $this->counter->next('work_category_position'),
                'active' => true,
                'is_demo' => false,
            ])->save();

            return $category;
        });

        $this->audit->record('lot.cree', 'Lot '.$category->code.' '.$category->name.' créé', $category->code);

        return response()->json(['data' => (new WorkCategoryResource($category->refresh()))->resolve($request)], 201);
    }

    public function update(WorkCategoryRequest $request, string $category): JsonResponse
    {
        $found = $this->find($category);
        $found->update($request->toData());
        $this->audit->record('lot.modifie', 'Lot '.$found->code.' '.$found->name.' modifié', $found->code);

        return response()->json(['data' => (new WorkCategoryResource($found->refresh()))->resolve($request)]);
    }

    public function setActive(Request $request, string $category): JsonResponse
    {
        $request->validate(['active' => ['required', 'boolean']]);
        $active = $request->boolean('active');

        $found = $this->find($category);
        $found->forceFill(['active' => $active])->save();
        $this->audit->record(
            $active ? 'lot.active' : 'lot.desactive',
            'Lot '.$found->code.($active ? ' réactivé' : ' désactivé'),
            $found->code,
        );

        return response()->json(['data' => (new WorkCategoryResource($found->refresh()))->resolve($request)]);
    }

    private function find(string $id): WorkCategory
    {
        abort_unless(Str::isUuid($id), 404);

        return WorkCategory::query()->findOrFail($id);
    }
}
