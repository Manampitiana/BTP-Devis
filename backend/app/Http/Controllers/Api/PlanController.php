<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Enums\ProjectStatus;
use App\Http\Controllers\Controller;
use App\Models\Level;
use App\Models\LevelPlan;
use App\Models\LevelPlanRevision;
use App\Models\Project;
use App\Models\Room;
use App\Models\User;
use App\Services\AuditLogger;
use App\Support\LocalDate;
use App\Support\Plan\PlanRules;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Plan d'un niveau (murs, ouvertures, pièces) et son historique. Lecture : droit « consulter » le métré ; écriture :
 * « modifier » le métré. Règles appliquées ICI, côté serveur :
 *
 *  - le plan est validé en entier (App\Support\Plan\PlanRules : bornes, polygones simples, ouvertures dans leur mur, pièces
 *    sans chevauchement) : aucun plan invalide n'est enregistré ;
 *  - les surfaces et métrés sont TOUJOURS recalculés par le serveur ; le navigateur n'envoie que le dessin ;
 *  - verrou optimiste : l'enregistrement cite la révision lue ; si quelqu'un d'autre a enregistré entre-temps, la réponse
 *    est 409 et rien n'est écrasé ;
 *  - chaque enregistrement ajoute une révision à l'historique (qui, quand, note) ; restaurer = enregistrer une ancienne révision ;
 *  - un projet archivé n'accepte plus de modification ; une pièce liée doit appartenir à CE niveau.
 */
final class PlanController extends Controller
{
    private const DENIED = 'Accès refusé : votre profil n’a pas le droit d’effectuer cette action.';

    /** Taille maximale du document enregistré (octets) et nombre de révisions conservées par plan. */
    private const MAX_BYTES = 500000;

    private const KEEP_REVISIONS = 100;

    public function __construct(private readonly AuditLogger $audit)
    {
    }

    public function show(Request $request, string $level): JsonResponse
    {
        $user = $this->user($request);
        abort_unless($user->hasPermission('consulter', 'metre'), 403, self::DENIED);
        $found = $this->level($user, $level);
        $plan = LevelPlan::query()->where('level_id', $found->id)->first();

        return response()->json(['data' => $this->present($plan)]);
    }

    public function save(Request $request, string $level): JsonResponse
    {
        $user = $this->user($request);
        abort_unless($user->hasPermission('modifier', 'metre'), 403, self::DENIED);
        $found = $this->level($user, $level);
        if ($found->project->status === ProjectStatus::Archive) {
            throw ValidationException::withMessages(['level' => ['Ce projet est archivé : on ne modifie plus ses plans.']]);
        }

        // Le contenu est lu tel quel : les filtres de requête (chaînes vides en null, espaces) ne doivent pas changer un plan.
        $payload = json_decode($request->getContent(), true);
        if (! is_array($payload) || ! array_key_exists('baseRevision', $payload) || ! is_int($payload['baseRevision']) || $payload['baseRevision'] < 0) {
            throw ValidationException::withMessages(['baseRevision' => ['Indiquez la révision du plan que vous avez lue.']]);
        }
        $note = $payload['note'] ?? null;
        if ($note !== null && (! is_string($note) || mb_strlen($note) > 190)) {
            throw ValidationException::withMessages(['note' => ['La note est trop longue (190 caractères au plus).']]);
        }
        $document = $payload['document'] ?? null;

        $errors = PlanRules::validate($document);
        if ($errors === []) {
            $errors = $this->roomLinkErrors($document, $found);
        }
        if ($errors === [] && strlen((string) json_encode($document)) > self::MAX_BYTES) {
            $errors = ['Le plan est trop volumineux.'];
        }
        if ($errors !== []) {
            throw ValidationException::withMessages(['document' => $errors]);
        }
        $document = PlanRules::normalize($document);

        $conflict = null;
        $plan = DB::transaction(function () use ($found, $payload, $document, $note, $user, &$conflict): ?LevelPlan {
            $plan = LevelPlan::query()->where('level_id', $found->id)->lockForUpdate()->first();
            $current = $plan?->revision ?? 0;
            if ($payload['baseRevision'] !== $current) {
                $conflict = $current;

                return null;
            }

            if ($plan === null) {
                $plan = new LevelPlan();
                $plan->forceFill(['level_id' => $found->id, 'revision' => 0, 'document' => $document, 'updated_by' => $user->id, 'updated_by_name' => $user->name])->save();
            }
            $plan->forceFill(['revision' => $current + 1, 'document' => $document, 'updated_by' => $user->id, 'updated_by_name' => $user->name])->save();

            $revision = new LevelPlanRevision();
            $revision->forceFill([
                'level_plan_id' => $plan->id, 'revision' => $plan->revision, 'document' => $document,
                'saved_by' => $user->id, 'saved_by_name' => $user->name, 'note' => $note !== null && trim($note) !== '' ? trim($note) : null, 'saved_at' => now(),
            ])->save();

            // Historique borné : on garde les dernières révisions (la courante en fait toujours partie).
            $stale = LevelPlanRevision::query()->where('level_plan_id', $plan->id)->orderByDesc('revision')->skip(self::KEEP_REVISIONS)->take(1000)->pluck('id');
            if ($stale->isNotEmpty()) {
                LevelPlanRevision::query()->whereIn('id', $stale)->delete();
            }

            return $plan;
        });

        if ($plan === null) {
            return response()->json([
                'message' => 'Ce plan a été modifié par quelqu’un d’autre depuis votre lecture : rechargez-le avant d’enregistrer.',
                'currentRevision' => $conflict,
            ], 409);
        }

        $this->audit->record('plan.enregistre', 'Plan du niveau '.$found->name.' enregistré (révision '.$plan->revision.')', $found->project->reference);

        return response()->json(['data' => $this->present($plan)]);
    }

    /** Historique : qui, quand, note. Du plus récent au plus ancien. */
    public function revisions(Request $request, string $level): JsonResponse
    {
        $user = $this->user($request);
        abort_unless($user->hasPermission('consulter', 'metre'), 403, self::DENIED);
        $found = $this->level($user, $level);
        $plan = LevelPlan::query()->where('level_id', $found->id)->first();

        $rows = $plan === null ? [] : LevelPlanRevision::query()->where('level_plan_id', $plan->id)->orderByDesc('revision')
            ->get(['revision', 'saved_by_name', 'note', 'saved_at'])
            ->map(static fn (LevelPlanRevision $r): array => [
                'revision' => $r->revision, 'savedBy' => $r->saved_by_name, 'savedAt' => $r->saved_at->toIso8601String(),
                'savedOn' => LocalDate::of($r->saved_at), 'note' => $r->note,
            ])->all();

        return response()->json(['data' => $rows]);
    }

    /** Une ancienne révision, avec son métré : de quoi la regarder, puis la restaurer en l'enregistrant. */
    public function revision(Request $request, string $level, string $revision): JsonResponse
    {
        $user = $this->user($request);
        abort_unless($user->hasPermission('consulter', 'metre'), 403, self::DENIED);
        $found = $this->level($user, $level);
        abort_unless(ctype_digit($revision), 404);
        $plan = LevelPlan::query()->where('level_id', $found->id)->firstOrFail();
        $row = LevelPlanRevision::query()->where('level_plan_id', $plan->id)->where('revision', (int) $revision)->firstOrFail();

        return response()->json(['data' => [
            'revision' => $row->revision, 'document' => $row->document, 'metrics' => PlanRules::metrics($row->document),
            'savedBy' => $row->saved_by_name, 'savedAt' => $row->saved_at->toIso8601String(), 'note' => $row->note,
        ]]);
    }

    // ------------------------------------------------------------------ Aides

    /**
     * Une pièce du plan liée à une pièce du projet doit être une pièce de CE niveau.
     *
     * @param  array<string, mixed>  $document
     * @return list<string>
     */
    private function roomLinkErrors(array $document, Level $level): array
    {
        $linked = [];
        foreach ($document['rooms'] as $r) {
            if (array_key_exists('roomId', $r)) {
                $linked[$r['roomId']] = $r['id'];
            }
        }
        if ($linked === []) {
            return [];
        }
        $known = Room::query()->where('level_id', $level->id)->whereIn('id', array_keys($linked))->pluck('id')->map(static fn (mixed $id): string => strtolower((string) $id))->all();
        $errors = [];
        foreach ($linked as $roomId => $planRoomId) {
            if (! in_array(strtolower((string) $roomId), $known, true)) {
                $errors[] = "Pièce {$planRoomId} : la pièce liée n’appartient pas à ce niveau.";
            }
        }

        return $errors;
    }

    /** @return array<string, mixed> */
    private function present(?LevelPlan $plan): array
    {
        if ($plan === null) {
            return ['exists' => false, 'revision' => 0, 'document' => null, 'metrics' => null];
        }

        return [
            'exists' => true,
            'revision' => $plan->revision,
            'document' => $plan->document,
            'metrics' => PlanRules::metrics($plan->document),
            'updatedBy' => $plan->updated_by_name,
            'updatedAt' => $plan->updated_at->toIso8601String(),
        ];
    }

    private function level(User $user, string $id): Level
    {
        abort_unless(Str::isUuid($id), 404);

        return Level::query()
            ->whereIn('project_id', Project::query()->visibleTo($user)->select('id'))
            ->with('project')
            ->findOrFail($id);
    }

    private function user(Request $request): User
    {
        /** @var User $user */
        $user = $request->user();

        return $user;
    }
}
