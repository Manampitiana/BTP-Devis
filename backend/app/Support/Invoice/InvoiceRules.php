<?php

declare(strict_types=1);

namespace App\Support\Invoice;

use App\Support\Estimate\Money;

/**
 * Règles de facturation et de paiement. Copie fidèle de src/lib/invoices.ts et de canAcceptPayment (src/lib/money.ts) :
 * le serveur est la référence, l'interface ne fait qu'aperçu et messages clairs. Classe pure (aucune dépendance au
 * framework), vérifiée par InvoiceVectorsTest qui rejoue des cas produits par le code TypeScript
 * (tests/Fixtures/invoice_vectors.json, voir frontend/verification/gen-invoice-vectors.ts).
 *
 * Tous les montants sont des entiers en Ariary.
 */
final class InvoiceRules
{
    /**
     * Montant réellement encaissé : seuls les paiements confirmés comptent.
     *
     * @param  list<array{status: string, amount: int}>  $payments
     */
    public static function confirmedPaid(array $payments): int
    {
        return Money::sum(array_map(
            static fn (array $p): int => $p['amount'],
            array_filter($payments, static fn (array $p): bool => $p['status'] === 'confirme'),
        ));
    }

    /**
     * Montant déjà engagé (confirmé ou en attente) : sert à empêcher de dépasser le solde.
     *
     * @param  list<array{status: string, amount: int}>  $payments
     */
    public static function committedPaid(array $payments): int
    {
        return Money::sum(array_map(
            static fn (array $p): int => $p['amount'],
            array_filter($payments, static fn (array $p): bool => $p['status'] === 'confirme' || $p['status'] === 'en_attente'),
        ));
    }

    /**
     * Statut affiché : brouillon, émise, partiellement payée, payée, échue ou annulée.
     *
     * @param  list<array{status: string, amount: int}>  $payments
     */
    public static function status(string $baseStatus, int $amount, ?string $dueDate, array $payments, string $today): string
    {
        if ($baseStatus === 'annulee') {
            return 'annulee';
        }
        if ($baseStatus === 'brouillon') {
            return 'brouillon';
        }
        $paid = self::confirmedPaid($payments);
        if ($paid >= $amount) {
            return 'payee';
        }
        if ($dueDate !== null && $dueDate !== '' && $dueDate < $today) {
            return 'echue';
        }

        return $paid > 0 ? 'partiellement_payee' : 'emise';
    }

    /**
     * Un paiement identique (même montant, date, moyen et référence, hors rejetés) existe-t-il déjà ?
     *
     * @param  list<array{status: string, amount: int, date: string, method: string, reference: ?string}>  $payments
     * @param  array{amount: int, date: string, method: string, reference: ?string}  $candidate
     */
    public static function hasDuplicate(array $payments, array $candidate): bool
    {
        $ref = mb_strtolower(trim($candidate['reference'] ?? ''));
        foreach ($payments as $p) {
            if ($p['status'] !== 'rejete'
                && $p['amount'] === $candidate['amount']
                && $p['date'] === $candidate['date']
                && $p['method'] === $candidate['method']
                && mb_strtolower(trim($p['reference'] ?? '')) === $ref) {
                return true;
            }
        }

        return false;
    }

    /** Message d'erreur si le montant d'une facture n'est pas acceptable, sinon null. */
    public static function amountError(int $amount, int $remaining): ?string
    {
        if ($amount <= 0) {
            return 'Le montant doit être un entier positif.';
        }
        if ($amount > $remaining) {
            return 'Le montant dépasse ce qu’il reste à facturer sur le devis.';
        }

        return null;
    }

    /**
     * Ce qui empêche d'émettre la facture (liste vide : prête).
     *
     * @return list<string>
     */
    public static function problemsBeforeEmit(int $amount, string $label, ?string $issueDate, ?string $dueDate): array
    {
        $problems = [];
        if (! ($amount > 0)) {
            $problems[] = 'Le montant doit être supérieur à 0.';
        }
        if (mb_strlen(trim($label)) < 2) {
            $problems[] = 'Le libellé est manquant.';
        }
        if ($dueDate === null || $dueDate === '') {
            $problems[] = 'Indiquez la date d’échéance.';
        }
        if ($issueDate !== null && $issueDate !== '' && $dueDate !== null && $dueDate !== '' && $dueDate < $issueDate) {
            $problems[] = 'L’échéance ne peut pas précéder la date d’émission.';
        }

        return $problems;
    }

    /** Refuse un paiement nul, négatif ou qui dépasse le solde dû. Null si le paiement est acceptable. */
    public static function paymentError(int $total, int $alreadyPaid, int $amount): ?string
    {
        if ($amount <= 0) {
            return 'Le montant doit être un entier positif';
        }
        if ($alreadyPaid + $amount > $total) {
            return 'Le paiement dépasse le solde dû';
        }

        return null;
    }
}
