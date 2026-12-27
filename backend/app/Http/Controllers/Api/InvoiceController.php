<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Enums\EstimateStatus;
use App\Enums\InvoiceBaseStatus;
use App\Enums\InvoiceKind;
use App\Enums\PaymentStatus;
use App\Http\Controllers\Controller;
use App\Http\Requests\InvoiceStoreRequest;
use App\Http\Requests\InvoiceUpdateRequest;
use App\Http\Requests\PaymentRequest;
use App\Http\Resources\InvoiceResource;
use App\Http\Resources\PaymentResource;
use App\Models\Estimate;
use App\Models\EstimateVersion;
use App\Models\Invoice;
use App\Models\Payment;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\Counter;
use App\Support\Invoice\InvoiceRules;
use App\Support\LocalDate;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Factures et paiements. Lecture : droit « consulter » les factures (middleware de la route) ; le compte « client »
 * ne voit que les factures ÉMISES de SES projets (Invoice::scopeVisibleTo). Règles appliquées ICI, côté serveur :
 *
 *  - seul un devis dont une version est ACCEPTÉE se facture ; le total des factures (hors annulées) ne dépasse
 *    jamais le total de cette version ; un solde couvre exactement ce qu'il reste ;
 *  - seul un brouillon se modifie ; l'émission exige un libellé, un montant et une échéance ;
 *  - un paiement se saisit sur une facture émise, sans jamais dépasser le solde dû (confirmé + en attente), sans
 *    doublon ; son montant ne se modifie jamais, seul son statut change (transitions contrôlées) ;
 *  - une facture qui a des paiements ne s'annule pas (un avoir serait nécessaire : non géré) ;
 *  - le statut « payée / partiellement payée / échue » n'est jamais stocké : il se déduit des paiements.
 *
 * Chaque écriture verrouille la ligne du devis (création, modification, émission) ou de la facture (paiements) DANS la
 * transaction : deux requêtes simultanées ne peuvent pas dépasser le montant du devis ni le solde d'une facture.
 */
final class InvoiceController extends Controller
{
    private const DENIED = 'Accès refusé : votre profil n’a pas le droit d’effectuer cette action.';

    private const KIND_LABEL = ['acompte' => 'Acompte', 'intermediaire' => 'Facture intermédiaire', 'solde' => 'Solde'];

    public function __construct(
        private readonly AuditLogger $audit,
        private readonly Counter $counter,
    ) {
    }

    public function index(Request $request): JsonResponse
    {
        $invoices = Invoice::query()->visibleTo($this->user($request))->with('payments')->orderByDesc('number')->get();

        return response()->json(['data' => $invoices->map(fn (Invoice $i): array => $this->row($request, $i))->all()]);
    }

    public function show(Request $request, string $invoice): JsonResponse
    {
        return response()->json(['data' => $this->row($request, $this->find($this->user($request), $invoice))]);
    }

    /** Crée une facture en brouillon sur un devis accepté, sans jamais dépasser le montant du devis. */
    public function store(InvoiceStoreRequest $request): JsonResponse
    {
        $user = $this->user($request);
        $data = $request->validated();
        $kind = InvoiceKind::from($data['kind']);

        $estimate = Estimate::query()->visibleTo($user)->find($data['estimateId']);
        if ($estimate === null) {
            throw ValidationException::withMessages(['estimateId' => ['Devis introuvable.']]);
        }

        $invoice = DB::transaction(function () use ($estimate, $data, $kind, $user): Invoice {
            // Le verrou du devis sérialise les créations et modifications de ses factures.
            Estimate::query()->whereKey($estimate->id)->lockForUpdate()->firstOrFail();

            $version = EstimateVersion::query()->with('sections.lines')
                ->where('estimate_id', $estimate->id)->where('status', EstimateStatus::Accepte->value)->first();
            if ($version === null) {
                throw ValidationException::withMessages(['estimateId' => ['Seul un devis accepté peut être facturé.']]);
            }

            $total = $version->totals()['total'];
            $this->assertAmount($kind, (int) $data['amount'], $total - $this->invoiced($estimate->id, null));

            $year = LocalDate::year();
            $invoice = new Invoice();
            $invoice->forceFill([
                'number' => sprintf('F-%d-%03d', $year, $this->counter->next('invoice:'.$year)),
                'project_id' => $estimate->project_id,
                'estimate_id' => $estimate->id,
                'estimate_version_id' => $version->id,
                'estimate_number' => $estimate->number,
                'estimate_title' => $estimate->title,
                'estimate_total' => $total,
                'kind' => $kind,
                'label' => trim((string) ($data['label'] ?? '')) !== '' ? trim($data['label']) : self::KIND_LABEL[$kind->value].' sur le devis '.$estimate->number,
                'amount' => (int) $data['amount'],
                'notes' => $data['notes'] ?? null,
                'base_status' => InvoiceBaseStatus::Brouillon,
                'is_demo' => false,
                'created_by' => $user->id,
                'created_by_name' => $user->name,
            ])->save();

            return $invoice;
        });

        $this->audit->record('facture.creee', 'Facture '.$invoice->number.' créée sur le devis '.$invoice->estimate_number, $invoice->number);

        return response()->json(['data' => (new InvoiceResource($invoice))->resolve($request)], 201);
    }

    /** Seul un brouillon est modifiable. Le contenu envoyé REMPLACE les champs : une date omise est effacée. */
    public function update(InvoiceUpdateRequest $request, string $invoice): JsonResponse
    {
        $found = $this->find($this->user($request), $invoice);
        $data = $request->validated();

        $updated = DB::transaction(function () use ($found, $data): Invoice {
            Estimate::query()->whereKey($found->estimate_id)->lockForUpdate()->firstOrFail();
            $locked = Invoice::query()->whereKey($found->id)->lockForUpdate()->firstOrFail();
            if ($locked->base_status !== InvoiceBaseStatus::Brouillon) {
                throw ValidationException::withMessages(['status' => ['Une facture émise ne peut plus être modifiée.']]);
            }

            $this->assertAmount($locked->kind, (int) $data['amount'], $locked->estimate_total - $this->invoiced($locked->estimate_id, $locked->id));

            $locked->forceFill([
                'label' => trim($data['label']),
                'amount' => (int) $data['amount'],
                'issue_date' => $data['issueDate'] ?? null,
                'due_date' => $data['dueDate'] ?? null,
                'notes' => $data['notes'] ?? null,
            ])->save();

            return $locked;
        });

        $this->audit->record('facture.modifiee', 'Facture '.$updated->number.' modifiée', $updated->number);

        return response()->json(['data' => (new InvoiceResource($updated))->resolve($request)]);
    }

    public function emit(Request $request, string $invoice): JsonResponse
    {
        $user = $this->user($request);
        $found = $this->find($user, $invoice);
        abort_unless($user->hasPermission('valider', 'invoices'), 403, self::DENIED);

        $emitted = DB::transaction(function () use ($found): Invoice {
            Estimate::query()->whereKey($found->estimate_id)->lockForUpdate()->firstOrFail();
            $locked = Invoice::query()->whereKey($found->id)->lockForUpdate()->firstOrFail();
            if ($locked->base_status !== InvoiceBaseStatus::Brouillon) {
                throw ValidationException::withMessages(['status' => ['Cette facture n’est pas un brouillon.']]);
            }

            $issueDate = $locked->issue_date?->toDateString() ?? LocalDate::today();
            $problems = InvoiceRules::problemsBeforeEmit($locked->amount, $locked->label, $issueDate, $locked->due_date?->toDateString());
            if ($problems !== []) {
                throw ValidationException::withMessages(['status' => ['La facture n’est pas prête : '.implode(' ', $problems)]]);
            }
            // Défense en profondeur : le total des factures ne dépasse jamais le devis.
            if ($this->invoiced($locked->estimate_id, null) > $locked->estimate_total) {
                throw ValidationException::withMessages(['status' => ['Le total des factures dépasse le montant du devis.']]);
            }

            $locked->forceFill(['issue_date' => $issueDate, 'base_status' => InvoiceBaseStatus::Emise])->save();

            return $locked;
        });

        $this->audit->record('facture.emise', 'Facture '.$emitted->number.' émise', $emitted->number);

        return response()->json(['data' => (new InvoiceResource($emitted))->resolve($request)]);
    }

    /** Une facture qui a reçu des paiements ne s'annule pas : elle demanderait un avoir (non géré ici). */
    public function cancel(Request $request, string $invoice): JsonResponse
    {
        $user = $this->user($request);
        $found = $this->find($user, $invoice);
        abort_unless($user->hasPermission('valider', 'invoices'), 403, self::DENIED);

        $cancelled = DB::transaction(function () use ($found): Invoice {
            $locked = Invoice::query()->whereKey($found->id)->lockForUpdate()->firstOrFail();
            if ($locked->base_status === InvoiceBaseStatus::Annulee) {
                throw ValidationException::withMessages(['status' => ['Cette facture est déjà annulée.']]);
            }
            $hasPayments = Payment::query()->where('invoice_id', $locked->id)
                ->whereIn('status', [PaymentStatus::Confirme->value, PaymentStatus::EnAttente->value])->exists();
            if ($hasPayments) {
                throw ValidationException::withMessages(['status' => ['Cette facture a des paiements enregistrés : elle ne peut pas être annulée sans avoir.']]);
            }

            $locked->forceFill(['base_status' => InvoiceBaseStatus::Annulee])->save();

            return $locked;
        });

        $this->audit->record('facture.annulee', 'Facture '.$cancelled->number.' annulée', $cancelled->number);

        return response()->json(['data' => (new InvoiceResource($cancelled))->resolve($request)]);
    }

    public function addPayment(PaymentRequest $request, string $invoice): JsonResponse
    {
        $user = $this->user($request);
        $found = $this->find($user, $invoice);
        $data = $request->validated();

        $payment = DB::transaction(function () use ($found, $data, $user): Payment {
            // Le verrou de la facture sérialise les paiements : deux requêtes ne peuvent pas dépasser le solde ensemble.
            $locked = Invoice::query()->whereKey($found->id)->lockForUpdate()->firstOrFail();
            if ($locked->base_status !== InvoiceBaseStatus::Emise) {
                throw ValidationException::withMessages(['status' => ['On ne peut enregistrer un paiement que sur une facture émise.']]);
            }

            $existing = $this->paymentsWire($locked);
            $amount = (int) $data['amount'];
            $error = InvoiceRules::paymentError($locked->amount, InvoiceRules::committedPaid($existing), $amount);
            if ($error !== null) {
                throw ValidationException::withMessages(['amount' => [$error]]);
            }
            $candidate = ['amount' => $amount, 'date' => $data['date'], 'method' => $data['method'], 'reference' => $data['reference'] ?? null];
            if (InvoiceRules::hasDuplicate($existing, $candidate)) {
                throw ValidationException::withMessages(['amount' => ['Un paiement identique (montant, date, mode et référence) existe déjà sur cette facture.']]);
            }

            $payment = new Payment();
            $payment->forceFill([
                'invoice_id' => $locked->id, 'amount' => $amount, 'date' => $data['date'], 'method' => $data['method'],
                'reference' => $data['reference'] ?? null, 'note' => $data['note'] ?? null, 'status' => $data['status'],
                'recorded_by' => $user->id, 'recorded_by_name' => $user->name, 'recorded_at' => now(),
            ])->save();

            return $payment;
        });

        $this->audit->record('paiement.enregistre', 'Paiement de '.$payment->amount.' Ar enregistré sur la facture '.$found->number, $found->number);

        return response()->json(['data' => (new PaymentResource($payment))->resolve($request)], 201);
    }

    public function setPaymentStatus(Request $request, string $payment): JsonResponse
    {
        $user = $this->user($request);
        abort_unless(Str::isUuid($payment), 404);
        $found = Payment::query()->whereHas('invoice', fn ($q) => $q->visibleTo($user))->findOrFail($payment);
        abort_unless($user->hasPermission('valider', 'payments'), 403, self::DENIED);

        $to = PaymentStatus::from($request->validate(
            ['status' => ['required', Rule::enum(PaymentStatus::class)]],
            ['status.required' => 'Choisissez un statut.', 'status.enum' => 'Statut invalide.'],
        )['status']);

        $updated = DB::transaction(function () use ($found, $to): Payment {
            $locked = Payment::query()->whereKey($found->id)->lockForUpdate()->firstOrFail();
            if (! $locked->status->canBecome($to)) {
                throw ValidationException::withMessages(['status' => ['Ce changement de statut n’est pas autorisé.']]);
            }
            $locked->forceFill(['status' => $to])->save();

            return $locked;
        });

        $this->audit->record('paiement.statut', 'Paiement passé au statut « '.$to->value.' »', $updated->id);

        return response()->json(['data' => (new PaymentResource($updated))->resolve($request)]);
    }

    // ------------------------------------------------------------------ Aides

    /** Total déjà facturé pour un devis, hors factures annulées (et hors la facture éventuellement exclue). */
    private function invoiced(string $estimateId, ?string $exceptId): int
    {
        return (int) Invoice::query()
            ->where('estimate_id', $estimateId)
            ->where('base_status', '!=', InvoiceBaseStatus::Annulee->value)
            ->when($exceptId !== null, fn ($q) => $q->whereKeyNot($exceptId))
            ->sum('amount');
    }

    /** Montant acceptable : entier positif, dans ce qu'il reste à facturer ; un solde couvre exactement le reste. */
    private function assertAmount(InvoiceKind $kind, int $amount, int $remaining): void
    {
        $error = InvoiceRules::amountError($amount, $remaining);
        if ($error !== null) {
            throw ValidationException::withMessages(['amount' => [$error]]);
        }
        if ($kind === InvoiceKind::Solde && $amount !== $remaining) {
            throw ValidationException::withMessages(['amount' => ['Le solde doit couvrir tout ce qu’il reste à facturer.']]);
        }
    }

    /**
     * Paiements de la facture au format des règles pures.
     *
     * @return list<array{status: string, amount: int, date: string, method: string, reference: ?string}>
     */
    private function paymentsWire(Invoice $invoice): array
    {
        return Payment::query()->where('invoice_id', $invoice->id)->get()->map(static fn (Payment $p): array => [
            'status' => $p->status->value, 'amount' => $p->amount, 'date' => $p->date->toDateString(),
            'method' => $p->method->value, 'reference' => $p->reference,
        ])->all();
    }

    /** @return array{invoice: array<string, mixed>, payments: list<array<string, mixed>>} */
    private function row(Request $request, Invoice $invoice): array
    {
        return [
            'invoice' => (new InvoiceResource($invoice))->resolve($request),
            'payments' => PaymentResource::collection($invoice->payments)->resolve($request),
        ];
    }

    /** Une facture que l'utilisateur a le droit de voir (sinon 404, sans révéler son existence). */
    private function find(User $user, string $id): Invoice
    {
        abort_unless(Str::isUuid($id), 404);

        return Invoice::query()->visibleTo($user)->with('payments')->findOrFail($id);
    }

    private function user(Request $request): User
    {
        /** @var User $user */
        $user = $request->user();

        return $user;
    }
}
