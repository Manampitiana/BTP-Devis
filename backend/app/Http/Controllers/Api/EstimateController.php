<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Enums\EstimateStatus;
use App\Enums\ProjectStatus;
use App\Http\Controllers\Controller;
use App\Http\Requests\EstimateStoreRequest;
use App\Http\Requests\EstimateVersionRequest;
use App\Http\Resources\EstimateResource;
use App\Models\Estimate;
use App\Models\EstimateVersion;
use App\Models\Project;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\Counter;
use App\Services\EstimateContent;
use App\Services\EstimateMetreImport;
use App\Support\LocalDate;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Devis et versions. Lecture : droit « consulter » les devis (middleware de la route) ; le compte « client » ne voit
 * que les versions déjà émises de SES projets (Estimate::scopeVisibleTo). Règles appliquées ICI, côté serveur :
 *
 *  - seul un BROUILLON se modifie ; dès la soumission, lots, lignes, quantités, prix et taux sont figés ;
 *  - les statuts suivent des transitions contrôlées ; soumettre ou émettre exige un devis complet (SubmissionCheck) ;
 *  - l'émission fige les totaux (issued_totals) ; les totaux affichés sont toujours recalculés par le serveur ;
 *  - une nouvelle version repart d'une copie d'une version figée ; une seule version d'un devis peut être acceptée ;
 *  - un devis n'est jamais supprimé : on annule une version.
 *
 * Chaque écriture verrouille la version (ou le devis) DANS la transaction : deux requêtes simultanées ne peuvent
 * pas modifier un brouillon en même temps qu'on l'émet.
 */
final class EstimateController extends Controller
{
    private const DENIED = 'Accès refusé : votre profil n’a pas le droit d’effectuer cette action.';

    public function __construct(
        private readonly AuditLogger $audit,
        private readonly Counter $counter,
        private readonly EstimateContent $content,
        private readonly EstimateMetreImport $importer,
    ) {
    }

    public function index(Request $request): JsonResponse
    {
        $user = $this->user($request);
        $query = Estimate::query()->visibleTo($user)->withContentFor($user)->orderByDesc('number');

        $projectId = $request->query('projectId');
        if (is_string($projectId) && Str::isUuid($projectId)) {
            $query->where('project_id', $projectId);
        }

        return response()->json(['data' => EstimateResource::collection($query->get())->resolve($request)]);
    }

    public function show(Request $request, string $estimate): JsonResponse
    {
        return response()->json(['data' => $this->present($request, $this->find($this->user($request), $estimate))]);
    }

    public function store(EstimateStoreRequest $request): JsonResponse
    {
        $user = $this->user($request);
        $data = $request->validated();

        $project = Project::query()->visibleTo($user)->find($data['projectId']);
        if ($project === null) {
            throw ValidationException::withMessages(['projectId' => ['Ce projet n’existe pas.']]);
        }
        if ($project->status === ProjectStatus::Archive) {
            throw ValidationException::withMessages(['projectId' => ['Ce projet est archivé : on ne crée pas de devis pour un projet archivé.']]);
        }

        $zero = ['overheadPct' => 0.0, 'discountPct' => 0.0, 'taxPct' => 0.0];
        $sections = $request->sections();
        if ($request->boolean('importMetre')) {
            // Le prix des matériaux est celui du serveur (prix en vigueur, pertes, conversions), pas celui du navigateur.
            $sections = $this->importer->build($project, [], LocalDate::today())['sections'];
        }
        $this->content->assertValid($project->id, $sections, $zero);

        $estimate = DB::transaction(function () use ($project, $data, $sections, $user): Estimate {
            $year = LocalDate::year();
            $number = sprintf('D-%d-%03d', $year, $this->counter->next('estimate:'.$year));

            $estimate = new Estimate();
            $estimate->forceFill([
                'project_id' => $project->id, 'number' => $number, 'title' => trim($data['title']),
                'created_by' => $user->id, 'created_by_name' => $user->name,
            ])->save();

            $version = $this->newVersion($estimate, 1, $user);
            $this->content->replace($version, $sections);

            return $estimate;
        });

        $this->audit->record('devis.cree', 'Devis '.$estimate->number.' créé pour le projet '.$project->reference, $estimate->number);

        return response()->json(['data' => $this->present($request, $this->find($user, $estimate->id))], 201);
    }

    /** Enregistre le contenu d'un brouillon, d'un bloc : refusé pour toute version figée. */
    public function saveVersion(EstimateVersionRequest $request, string $estimate, string $version): JsonResponse
    {
        $user = $this->user($request);
        $found = $this->find($user, $estimate);
        $sections = $request->sections();
        $params = $request->params();
        $data = $request->validated();

        $this->content->assertValid($found->project_id, $sections, $params);

        DB::transaction(function () use ($found, $version, $sections, $params, $data): void {
            $locked = $this->lockedVersion($found, $version);
            $this->assertEditable($locked);

            $this->content->replace($locked, $sections);
            $locked->forceFill([
                'overhead_pct' => $params['overheadPct'], 'discount_pct' => $params['discountPct'], 'tax_pct' => $params['taxPct'],
                'valid_until' => $data['validUntil'] ?? null,
                'payment_terms' => $data['paymentTerms'] ?? null,
                'exclusions' => $data['exclusions'] ?? null,
            ])->save();
        });

        $this->audit->record('devis.enregistre', 'Devis '.$found->number.', version '.$this->versionNumber($found, $version).' enregistrée', $found->number);

        return response()->json(['data' => $this->present($request, $this->find($user, $found->id))]);
    }

    public function setStatus(Request $request, string $estimate, string $version): JsonResponse
    {
        $user = $this->user($request);
        $found = $this->find($user, $estimate);
        $to = EstimateStatus::from($request->validate(
            ['status' => ['required', Rule::enum(EstimateStatus::class)]],
            ['status.required' => 'Choisissez un statut.', 'status.enum' => 'Statut invalide.'],
        )['status']);

        // Soumettre et suivre la réponse du client : « modifier » ; renvoyer en rédaction, émettre, annuler : « valider ».
        abort_unless($user->hasPermission($to->requiredAction(), 'estimates'), 403, self::DENIED);

        $from = DB::transaction(function () use ($found, $version, $to, $user): EstimateStatus {
            $locked = $this->lockedVersion($found, $version);
            $from = $locked->status;
            if (! $from->canBecome($to)) {
                throw ValidationException::withMessages(['status' => ['Ce changement de statut n’est pas autorisé.']]);
            }

            if ($to === EstimateStatus::EnValidation || $to === EstimateStatus::Envoye) {
                $locked->load('sections.lines');
                $problems = $locked->submissionProblems(LocalDate::today());
                if ($problems !== []) {
                    throw ValidationException::withMessages(['status' => ['Le devis n’est pas prêt : '.implode(' ', $problems)]]);
                }
            }

            if ($to === EstimateStatus::Accepte) {
                $other = EstimateVersion::query()->where('estimate_id', $found->id)->whereKeyNot($locked->id)->where('status', EstimateStatus::Accepte->value)->exists();
                if ($other) {
                    throw ValidationException::withMessages(['status' => ['Une autre version de ce devis est déjà acceptée.']]);
                }
            }

            $locked->status = $to;
            if ($to === EstimateStatus::Envoye) {
                // L'émission fige : qui, quand, et les totaux tels qu'ils étaient (CA-08, CA-09).
                $locked->forceFill(['issued_at' => now(), 'issued_by' => $user->id, 'issued_by_name' => $user->name, 'issued_totals' => $locked->totals()]);
            }
            if (in_array($to, [EstimateStatus::Accepte, EstimateStatus::Refuse, EstimateStatus::Expire, EstimateStatus::Annule], true)) {
                $locked->responded_at = now();
            }
            $locked->save();

            return $from;
        });

        $this->audit->record(
            'devis.statut',
            'Devis '.$found->number.', version '.$this->versionNumber($found, $version).' : '.$from->value.' vers '.$to->value,
            $found->number,
        );

        return response()->json(['data' => $this->present($request, $this->find($user, $found->id))]);
    }

    /** Nouvelle version : copie de la version courante, à condition qu'elle soit sortie de la rédaction. */
    public function createVersion(Request $request, string $estimate): JsonResponse
    {
        $user = $this->user($request);
        $found = $this->find($user, $estimate);

        $number = DB::transaction(function () use ($found, $user): int {
            // Le verrou du devis sérialise les créations : deux requêtes ne peuvent pas prendre le même numéro.
            Estimate::query()->whereKey($found->id)->lockForUpdate()->firstOrFail();
            $latest = EstimateVersion::query()->where('estimate_id', $found->id)->orderByDesc('number')->firstOrFail();
            if (! $latest->status->isIssued()) {
                throw ValidationException::withMessages(['status' => ['La version courante est encore en cours de rédaction.']]);
            }

            $copy = $this->newVersion($found, $latest->number + 1, $user);
            $copy->forceFill([
                'overhead_pct' => $latest->overhead_pct, 'discount_pct' => $latest->discount_pct, 'tax_pct' => $latest->tax_pct,
                'valid_until' => $latest->valid_until, 'payment_terms' => $latest->payment_terms, 'exclusions' => $latest->exclusions,
            ])->save();
            $this->content->copy($latest, $copy);

            return $copy->number;
        });

        $this->audit->record('devis.version', 'Devis '.$found->number.' : version '.$number.' créée', $found->number);

        return response()->json(['data' => $this->present($request, $this->find($user, $found->id))], 201);
    }

    /**
     * Ajoute au brouillon les lignes de métré utilisables du projet (mesures validées, ou calculées sur un ouvrage non
     * structurel), valorisées par le SERVEUR. Réponse : le devis, ce qui a été importé, ce qui l'était déjà et ce qui
     * a été écarté (avec la raison).
     */
    public function importMetre(Request $request, string $estimate, string $version): JsonResponse
    {
        $user = $this->user($request);
        $found = $this->find($user, $estimate);
        abort_unless($user->hasPermission('modifier', 'estimates') && $user->hasPermission('consulter', 'metre'), 403, self::DENIED);

        $result = DB::transaction(function () use ($found, $version): array {
            $locked = $this->lockedVersion($found, $version);
            $this->assertEditable($locked);

            $result = $this->importer->build($found->project, $this->content->importedMetreIds($locked), LocalDate::today());
            $this->content->append($locked, $result['sections']);

            return $result;
        });

        $this->audit->record(
            'devis.import_metre',
            'Devis '.$found->number.' : '.$result['imported'].' ligne(s) importée(s) du métré',
            $found->number,
        );

        return response()->json(['data' => [
            'estimate' => $this->present($request, $this->find($user, $found->id)),
            'imported' => $result['imported'],
            'alreadyImported' => $result['alreadyImported'],
            'skipped' => $result['skipped'],
        ]]);
    }

    // ------------------------------------------------------------------ Aides

    private function newVersion(Estimate $estimate, int $number, User $user): EstimateVersion
    {
        $version = new EstimateVersion();
        $version->forceFill([
            'estimate_id' => $estimate->id, 'number' => $number, 'status' => EstimateStatus::Brouillon,
            'created_by' => $user->id, 'created_by_name' => $user->name,
        ])->save();

        return $version;
    }

    /** La version, verrouillée pour la transaction en cours ; elle doit appartenir à ce devis. */
    private function lockedVersion(Estimate $estimate, string $id): EstimateVersion
    {
        abort_unless(Str::isUuid($id), 404);

        return EstimateVersion::query()->whereKey($id)->where('estimate_id', $estimate->id)->lockForUpdate()->firstOrFail();
    }

    private function assertEditable(EstimateVersion $version): void
    {
        if (! $version->status->isEditable()) {
            throw ValidationException::withMessages(['status' => ['Cette version est verrouillée : créez une nouvelle version pour la modifier.']]);
        }
    }

    private function versionNumber(Estimate $estimate, string $versionId): int
    {
        return (int) EstimateVersion::query()->whereKey($versionId)->where('estimate_id', $estimate->id)->value('number');
    }

    /** @return array<string, mixed> */
    private function present(Request $request, Estimate $estimate): array
    {
        return (new EstimateResource($estimate))->resolve($request);
    }

    /** Un devis que l'utilisateur a le droit de voir, avec le contenu qu'il a le droit d'en voir (sinon 404). */
    private function find(User $user, string $id): Estimate
    {
        abort_unless(Str::isUuid($id), 404);

        return Estimate::query()->visibleTo($user)->withContentFor($user)->findOrFail($id);
    }

    private function user(Request $request): User
    {
        /** @var User $user */
        $user = $request->user();

        return $user;
    }
}
