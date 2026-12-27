<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Enums\MeasurementStatus;
use App\Enums\MetreMethod;
use App\Http\Controllers\Controller;
use App\Http\Requests\MetreLineRequest;
use App\Http\Resources\MetreLineResource;
use App\Models\MetreLine;
use App\Models\Project;
use App\Models\Room;
use App\Models\User;
use App\Models\WorkItem;
use App\Services\AuditLogger;
use App\Support\Metre\MetreCalculator;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Lignes de métré d'un projet. Lecture : droit « consulter » le métré (middleware sur la route) ; création :
 * « créer » ; modification : « modifier » (voir MetreLineRequest) ; suppression : « modifier ».
 *
 * Le résultat est recalculé par le serveur (jamais lu de la requête) et conservé comme instantané. Règles :
 *  - une quantité nouvelle ou modifiée repart « à vérifier » (ou « calculée », « brouillon » si rien ne l'impose) :
 *    elle ne garde jamais un statut choisi pour l'ancienne quantité ;
 *  - un ouvrage structurel, ou une pièce non validée, impose « à vérifier » : une mesure ne peut pas être « calculée » ;
 *  - valider ou rejeter est une décision humaine : droit « valider » le métré ;
 *  - une mesure validée est verrouillée (modification, suppression) pour qui n'a pas ce droit.
 */
final class MetreLineController extends Controller
{
    private const DENIED = 'Accès refusé : votre profil n’a pas le droit d’effectuer cette action.';

    public function __construct(
        private readonly AuditLogger $audit,
        private readonly MetreCalculator $calculator,
    ) {
    }

    public function index(Request $request, string $project): JsonResponse
    {
        $found = $this->project($this->user($request), $project);
        $lines = MetreLine::query()->where('project_id', $found->id)->orderBy('created_at')->orderBy('id')->get();

        return response()->json(['data' => MetreLineResource::collection($lines)->resolve($request)]);
    }

    public function store(MetreLineRequest $request, string $project): JsonResponse
    {
        $user = $this->user($request);
        $found = $this->project($user, $project);
        $data = $request->validated();

        $item = $this->activeItem($data['workItemId']);
        $room = $this->room($found, MetreMethod::from($data['method']), $data['roomId'] ?? null);
        $computed = $this->calculator->compute(MetreMethod::from($data['method']), $request->inputs(), $item->unit, $room, $item->structural);

        $line = new MetreLine();
        $this->fill($line, $found, $item, $room, $request, $computed['result']);
        // À la création, le statut vient du calcul : le choix de l'utilisateur n'est pas lu.
        $this->stamp($line, MeasurementStatus::from(MetreCalculator::initialStatus($computed['result'])), null, $user);
        $line->save();

        $this->audit->record('metre.cree', 'Ligne de métré '.$item->code.' ajoutée au projet '.$found->reference, $found->reference);

        return response()->json(['data' => (new MetreLineResource($line->refresh()))->resolve($request)], 201);
    }

    public function update(MetreLineRequest $request, string $line): JsonResponse
    {
        $user = $this->user($request);
        $found = $this->line($user, $line);
        $this->assertNotLocked($user, $found);
        $data = $request->validated();

        $method = MetreMethod::from($data['method']);
        $item = $data['workItemId'] === $found->work_item_id ? $this->item($data['workItemId']) : $this->activeItem($data['workItemId']);
        $room = $this->room($found->project, $method, $data['roomId'] ?? null);
        $computed = $this->calculator->compute($method, $request->inputs(), $item->unit, $room, $item->structural);
        $result = $computed['result'];

        $previous = $found->status;
        $changed = $found->work_item_id !== $item->id
            || $found->method !== $method
            || $found->room_id !== $room?->id
            || (float) $found->quantity !== (float) $result['value'];

        // Une quantité qui change doit être revérifiée : le statut demandé pour l'ancienne n'a plus de sens.
        $status = $changed
            ? MeasurementStatus::from(MetreCalculator::initialStatus($result))
            : $this->requestedStatus($user, MeasurementStatus::from($data['status']), $previous, $result);

        $this->fill($found, $found->project, $item, $room, $request, $result);
        $this->stamp($found, $status, $previous, $user);
        $found->save();

        $reference = $found->project->reference;
        $this->audit->record('metre.modifie', 'Ligne de métré '.$item->code.' modifiée', $reference);
        if ($previous !== $status) {
            $this->audit->record('metre.statut', 'Ligne de métré '.$item->code.' : '.$previous->value.' vers '.$status->value, $reference);
        }

        return response()->json(['data' => (new MetreLineResource($found->refresh()))->resolve($request)]);
    }

    public function destroy(Request $request, string $line): Response
    {
        $user = $this->user($request);
        $found = $this->line($user, $line);
        abort_unless($user->hasPermission('modifier', 'metre'), 403, self::DENIED);
        $this->assertNotLocked($user, $found);

        $reference = $found->project->reference;
        $code = $found->workItem->code;
        $found->delete();
        $this->audit->record('metre.supprime', 'Ligne de métré '.$code.' supprimée', $reference);

        return response()->noContent();
    }

    // ---------------------------------------------------------------- Règles

    /**
     * Statut demandé pour une quantité inchangée. Valider ou rejeter demande le droit « valider » ; une mesure
     * signalée « à vérifier » par le calcul (ouvrage structurel, pièce non validée) ou saisie à la main ne peut pas
     * être déclarée « calculée ».
     *
     * @param  array{status: string, manual: bool}  $result
     */
    private function requestedStatus(User $user, MeasurementStatus $requested, MeasurementStatus $previous, array $result): MeasurementStatus
    {
        if ($requested === $previous) {
            return $requested;
        }
        if ($requested->isDecision() && ! $user->hasPermission('valider', 'metre')) {
            abort(403, 'Seules les personnes autorisées peuvent valider ou rejeter une mesure.');
        }
        if ($requested === MeasurementStatus::Calculee && $result['status'] === 'a_verifier') {
            throw ValidationException::withMessages(['status' => ['Cette mesure doit rester « à vérifier » : ouvrage structurel ou dimensions non validées.']]);
        }
        if ($requested === MeasurementStatus::Calculee && $result['manual']) {
            throw ValidationException::withMessages(['status' => ['Une saisie manuelle n’est pas « calculée » : contrôlez-la, puis faites-la valider.']]);
        }

        return $requested;
    }

    /** Une mesure validée est verrouillée pour ceux qui n'ont pas le droit de valider. */
    private function assertNotLocked(User $user, MetreLine $line): void
    {
        if ($line->status === MeasurementStatus::Validee && ! $user->hasPermission('valider', 'metre')) {
            abort(403, 'Cette mesure est validée : seule une personne autorisée peut la modifier ou la supprimer.');
        }
    }

    /**
     * Traçabilité : auteur et date de la dernière saisie, validation (qui, quand). La date de validation ne bouge
     * pas tant que la mesure reste validée.
     */
    private function stamp(MetreLine $line, MeasurementStatus $status, ?MeasurementStatus $previous, User $user): void
    {
        $stillValidated = $previous === MeasurementStatus::Validee && $status === MeasurementStatus::Validee;

        $line->forceFill([
            'status' => $status,
            'recorded_by' => $user->id,
            'recorded_by_name' => $user->name,
            'recorded_at' => now(),
        ]);

        if ($status !== MeasurementStatus::Validee) {
            $line->forceFill(['validated_by' => null, 'validated_by_name' => null, 'validated_at' => null]);
        } elseif (! $stillValidated) {
            $line->forceFill(['validated_by' => $user->id, 'validated_by_name' => $user->name, 'validated_at' => now()]);
        }
    }

    /**
     * @param  array<string, mixed>  $result
     */
    private function fill(MetreLine $line, Project $project, WorkItem $item, ?Room $room, MetreLineRequest $request, array $result): void
    {
        $line->forceFill([
            'project_id' => $project->id,
            'work_item_id' => $item->id,
            'room_id' => $room?->id,
            'method' => $request->validated()['method'],
            'inputs' => $request->inputs(),
            'result' => $result,
            'quantity' => $result['value'],
            'unit' => $result['unit'],
            'note' => $request->validated()['note'] ?? null,
        ]);
    }

    // ------------------------------------------------------------- Recherches

    private function item(string $id): WorkItem
    {
        return WorkItem::query()->findOrFail($id);
    }

    /** Un ouvrage désactivé ne reçoit pas de nouvelle ligne. */
    private function activeItem(string $id): WorkItem
    {
        $item = $this->item($id);
        if (! $item->active) {
            throw ValidationException::withMessages(['workItemId' => ['Cet ouvrage est désactivé : choisissez un ouvrage actif.']]);
        }

        return $item;
    }

    /** La pièce, pour les méthodes qui en ont besoin ; elle doit appartenir au même projet. */
    private function room(Project $project, MetreMethod $method, ?string $roomId): ?Room
    {
        if (! $method->needsRoom()) {
            return null;
        }
        if ($roomId === null) {
            throw ValidationException::withMessages(['roomId' => ['Choisissez une pièce']]);
        }

        $room = Room::query()->whereKey($roomId)->where('project_id', $project->id)->first();
        if ($room === null) {
            throw ValidationException::withMessages(['roomId' => ['Cette pièce n’appartient pas à ce projet.']]);
        }

        return $room;
    }

    private function project(User $user, string $id): Project
    {
        abort_unless(Str::isUuid($id), 404);

        return Project::query()->visibleTo($user)->findOrFail($id);
    }

    private function line(User $user, string $id): MetreLine
    {
        abort_unless(Str::isUuid($id), 404);

        return MetreLine::query()
            ->whereIn('project_id', Project::query()->visibleTo($user)->select('id'))
            ->with(['project', 'workItem'])
            ->findOrFail($id);
    }

    private function user(Request $request): User
    {
        /** @var User $user */
        $user = $request->user();

        return $user;
    }
}
