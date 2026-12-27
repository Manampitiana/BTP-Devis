<?php

declare(strict_types=1);

namespace App\Enums;

/**
 * Annexe B : statut d'une version de devis. Mêmes valeurs et mêmes transitions que src/types/estimate.ts
 * et src/lib/estimates.ts (TRANSITIONS). Un statut final n'a pas de sortie : on crée une nouvelle version.
 */
enum EstimateStatus: string
{
    case Brouillon = 'brouillon';
    case EnValidation = 'en_validation';
    case Envoye = 'envoye';
    case Accepte = 'accepte';
    case Refuse = 'refuse';
    case Expire = 'expire';
    case Annule = 'annule';

    /** @return list<self> */
    public function transitions(): array
    {
        return match ($this) {
            self::Brouillon => [self::EnValidation, self::Annule],
            self::EnValidation => [self::Brouillon, self::Envoye, self::Annule],
            self::Envoye => [self::Accepte, self::Refuse, self::Expire, self::Annule],
            default => [],
        };
    }

    public function canBecome(self $to): bool
    {
        return in_array($to, $this->transitions(), true);
    }

    /** Seul un brouillon est modifiable : dès la validation, les données financières sont figées. */
    public function isEditable(): bool
    {
        return $this === self::Brouillon;
    }

    /** Version sortie de la rédaction : seule celle-là est visible du compte « client ». */
    public function isIssued(): bool
    {
        return $this !== self::Brouillon && $this !== self::EnValidation;
    }

    /**
     * Droit exigé pour passer À ce statut (même règle que le service simulé) : soumettre et suivre la réponse du
     * client demandent « modifier » ; renvoyer en rédaction, émettre et annuler demandent « valider ».
     */
    public function requiredAction(): string
    {
        return match ($this) {
            self::EnValidation, self::Accepte, self::Refuse, self::Expire => 'modifier',
            default => 'valider',
        };
    }

    /** @return list<string> */
    public static function issuedValues(): array
    {
        return array_values(array_map(
            static fn (self $s): string => $s->value,
            array_filter(self::cases(), static fn (self $s): bool => $s->isIssued()),
        ));
    }
}
