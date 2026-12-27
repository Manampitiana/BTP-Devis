<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Enums\EstimateStatus;
use App\Enums\ProjectStatus;
use App\Http\Controllers\Controller;
use App\Http\Requests\ExpenseRequest;
use App\Http\Resources\ExpenseResource;
use App\Models\Estimate;
use App\Models\EstimateSection;
use App\Models\EstimateVersion;
use App\Models\Expense;
use App\Models\Project;
use App\Models\User;
use App\Services\AuditLogger;
use App\Support\Estimate\Money;
use App\Support\Tracking\TrackingRules;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Dépenses réelles d'un projet et suivi budget / engagé / dépensé. Lecture : droit « consulter » les dépenses
 * (middleware de la route) ; écriture : « créer » (saisie) et « modifier » (correction, retrait) par la FormRequest ou
 * le contrôleur. Règles appliquées ICI, côté serveur :
 *
 *  - le projet de la dépense vient de l'adresse et ne change jamais ; un projet archivé n'accepte plus d'écriture ;
 *  - montant : entier positif en Ariary ; état : engagé (pas encore payé) ou dépensé (argent sorti) ;
 *  - une dépense retirée du suivi l'est par suppression logique : l'historique la garde, le journal d'audit aussi ;
 *  - le suivi (écart global, par catégorie, par lot, marges) est calculé par le serveur (TrackingRules).
 */
final class ExpenseController extends Controller
{
    private const DENIED = 'Accès refusé : votre profil n’a pas le droit d’effectuer cette action.';

    public function __construct(private readonly AuditLogger $audit)
    {
    }

    /** Toutes les dépenses des projets visibles, tous projets confondus (rapports). */
    public function indexAll(Request $request): JsonResponse
    {
        $expenses = Expense::query()->visibleTo($this->user($request))->orderByDesc('date')->orderByDesc('recorded_at')->orderBy('id')->get();

        return response()->json(['data' => ExpenseResource::collection($expenses)->resolve($request)]);
    }

    public function index(Request $request, string $project): JsonResponse
    {
        $found = $this->project($this->user($request), $project);
        $expenses = Expense::query()->where('project_id', $found->id)->orderByDesc('date')->orderByDesc('recorded_at')->orderBy('id')->get();

        return response()->json(['data' => ExpenseResource::collection($expenses)->resolve($request)]);
    }

    public function store(ExpenseRequest $request, string $project): JsonResponse
    {
        $user = $this->user($request);
        $found = $this->writableProject($user, $project);

        $expense = new Expense();
        $expense->forceFill($this->attributes($request->validated(), $user) + ['project_id' => $found->id, 'is_demo' => false])->save();

        $this->audit->record('depense.creee', 'Dépense « '.$expense->label.' » de '.$expense->amount.' Ar créée sur le projet '.$found->reference, $found->reference);

        return response()->json(['data' => (new ExpenseResource($expense))->resolve($request)], 201);
    }

    public function update(ExpenseRequest $request, string $expense): JsonResponse
    {
        $user = $this->user($request);
        $found = $this->expense($user, $expense);
        $project = $this->writableProject($user, $found->project_id);

        $found->forceFill($this->attributes($request->validated(), $user))->save();

        $this->audit->record('depense.modifiee', 'Dépense « '.$found->label.' » modifiée sur le projet '.$project->reference, $project->reference);

        return response()->json(['data' => (new ExpenseResource($found))->resolve($request)]);
    }

    /** Retire la dépense du suivi (suppression logique). */
    public function destroy(Request $request, string $expense): JsonResponse
    {
        $user = $this->user($request);
        $found = $this->expense($user, $expense);
        abort_unless($user->hasPermission('modifier', 'expenses'), 403, self::DENIED);
        $project = $this->writableProject($user, $found->project_id);

        $found->delete();

        $this->audit->record('depense.supprimee', 'Dépense « '.$found->label.' » de '.$found->amount.' Ar retirée du projet '.$project->reference, $project->reference);

        return response()->json(null, 204);
    }

    /**
     * Suivi d'un projet : le devis de référence (le plus récent qui a une version acceptée) contre les dépenses.
     * Sans devis accepté : « source » et « project » valent null, les dépenses restent « hors budget ».
     */
    public function tracking(Request $request, string $project): JsonResponse
    {
        $found = $this->project($this->user($request), $project);

        $estimate = Estimate::query()
            ->where('project_id', $found->id)
            ->whereHas('versions', static fn ($v) => $v->where('status', EstimateStatus::Accepte->value))
            ->orderByDesc('number')
            ->first();
        $version = $estimate === null ? null : EstimateVersion::query()->with('sections.lines')
            ->where('estimate_id', $estimate->id)->where('status', EstimateStatus::Accepte->value)->orderByDesc('number')->first();

        $expenses = Expense::query()->where('project_id', $found->id)->get()->map(static fn (Expense $e): array => [
            'state' => $e->state->value, 'amount' => $e->amount, 'category' => $e->category->value, 'lot' => $e->lot,
        ])->all();

        $totals = $version?->totals();
        $budget = $totals === null ? null : ['directCost' => $totals['directCost'], 'subtotalAfterDiscount' => $totals['subtotalAfterDiscount']];
        $sections = $version === null ? [] : $version->sections->map(static fn (EstimateSection $s): array => [
            'name' => $s->name,
            'total' => Money::sum($s->lines->map(static fn ($l): int => Money::lineAmount($l->quantity, $l->unit_price))->all()),
        ])->all();

        return response()->json(['data' => [
            'source' => $estimate === null || $version === null ? null : [
                'estimateId' => $estimate->id, 'estimateNumber' => $estimate->number, 'estimateTitle' => $estimate->title,
                'versionId' => $version->id, 'versionNumber' => $version->number,
            ],
            'project' => $totals === null ? null : TrackingRules::project($totals['directCost'], $expenses),
            'byCategory' => TrackingRules::byCategory($totals['byCategory'] ?? null, $expenses),
            'byLot' => TrackingRules::byLot($sections, $expenses),
            'margins' => TrackingRules::margins($budget, $expenses),
        ]]);
    }

    // ------------------------------------------------------------------ Aides

    /**
     * Champs écrits depuis la saisie : les facultatifs omis sont effacés ; l'auteur et la date sont ceux de l'écriture.
     *
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function attributes(array $data, User $user): array
    {
        $opt = static fn (string $key): ?string => isset($data[$key]) && trim((string) $data[$key]) !== '' ? trim((string) $data[$key]) : null;

        return [
            'category' => $data['category'],
            'lot' => $opt('lot'),
            'label' => trim((string) $data['label']),
            'amount' => (int) $data['amount'],
            'date' => $data['date'],
            'supplier' => $opt('supplier'),
            'reference' => $opt('reference'),
            'state' => $data['state'],
            'note' => $opt('note'),
            'recorded_by' => $user->id,
            'recorded_by_name' => $user->name,
            'recorded_at' => now(),
        ];
    }

    private function project(User $user, string $id): Project
    {
        abort_unless(Str::isUuid($id), 404);

        return Project::query()->visibleTo($user)->findOrFail($id);
    }

    /** Un projet qui accepte encore des écritures : pas un projet archivé. */
    private function writableProject(User $user, string $id): Project
    {
        $project = $this->project($user, $id);
        if ($project->status === ProjectStatus::Archive) {
            throw ValidationException::withMessages(['projectId' => ['Ce projet est archivé : on ne modifie plus ses dépenses.']]);
        }

        return $project;
    }

    private function expense(User $user, string $id): Expense
    {
        abort_unless(Str::isUuid($id), 404);

        return Expense::query()->visibleTo($user)->findOrFail($id);
    }

    private function user(Request $request): User
    {
        /** @var User $user */
        $user = $request->user();

        return $user;
    }
}
