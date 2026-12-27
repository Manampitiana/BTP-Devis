<?php

declare(strict_types=1);

namespace App\Support\Plan;

/**
 * Plan d'un niveau : validation et calculs de métré. Copie fidèle de frontend/src/lib/plan.ts : le serveur est la
 * référence (le navigateur n'envoie qu'un plan, jamais ses surfaces), l'interface ne fait qu'aperçu. Mêmes bornes, mêmes
 * messages, même ordre de contrôles. Classe pure, vérifiée par PlanVectorsTest qui rejoue des cas produits par le code
 * TypeScript (tests/Fixtures/plan_vectors.json, voir frontend/verification/gen-plan-vectors.ts).
 *
 * Mesures : entiers en MILLIMÈTRES, axe y vers le bas. Un plan n'est pas un justificatif de structure (cahier, 2.3).
 *
 * Limite assumée : le chevauchement de deux pièces repose sur les croisements de côtés, les sommets et les milieux de
 * côtés ; il couvre les plans réels (pièces rectilignes), pas deux polygones concaves enchevêtrés à dessein.
 */
final class PlanRules
{
    public const MAX_COORD = 200000;
    public const MIN_WALL = 100;
    public const MIN_THICKNESS = 50;
    public const MAX_THICKNESS = 1000;
    public const MIN_OPENING_WIDTH = 300;
    public const MAX_OPENING_WIDTH = 6000;
    public const MIN_OPENING_HEIGHT = 300;
    public const MAX_OPENING_HEIGHT = 4000;
    public const MAX_SILL = 3000;
    public const MIN_ROOM_HEIGHT = 1800;
    public const MAX_ROOM_HEIGHT = 6000;
    public const MIN_ROOM_AREA2 = 1000000;
    public const MAX_WALLS = 400;
    public const MAX_OPENINGS = 600;
    public const MAX_ROOMS = 100;
    public const MAX_ROOM_POINTS = 100;
    public const MAX_NAME_LENGTH = 190;
    public const MAX_ERRORS = 20;
    public const ADJACENT_TOLERANCE = 5;
    public const MIN_OVERLAP = 1;
    public const COVER_TOLERANCE = 10;

    private const WALL_KINDS = ['exterior', 'interior'];
    private const OPENING_KINDS = ['door', 'window', 'other'];

    // ------------------------------------------------------------------ Outils

    public static function round3(float|int $n): float
    {
        return floor($n * 1000 + 0.5) / 1000;
    }

    private static function roundInt(float|int $n): int
    {
        return (int) floor($n + 0.5);
    }

    /** Représentation d'une valeur comme le ferait String(x) en JavaScript (messages identiques des deux côtés). */
    private static function jsString(mixed $v, bool $present = true): string
    {
        if (! $present) {
            return 'undefined';
        }
        if ($v === null) {
            return 'null';
        }
        if (is_bool($v)) {
            return $v ? 'true' : 'false';
        }
        if (is_array($v)) {
            return array_is_list($v) ? implode(',', array_map(static fn (mixed $x): string => self::jsString($x), $v)) : '[object Object]';
        }

        return (string) $v;
    }

    private static function isObj(mixed $v): bool
    {
        return is_array($v) && ! array_is_list($v);
    }

    private static function validPoint(mixed $p): bool
    {
        return is_array($p) && array_is_list($p) && count($p) === 2 && is_int($p[0]) && is_int($p[1])
            && abs($p[0]) <= self::MAX_COORD && abs($p[1]) <= self::MAX_COORD;
    }

    /** @param  array{0: int, 1: int}  $a @param  array{0: int, 1: int}  $b */
    public static function dist(array $a, array $b): float
    {
        return sqrt(($b[0] - $a[0]) * ($b[0] - $a[0]) + ($b[1] - $a[1]) * ($b[1] - $a[1]));
    }

    private static function cross(int|float $ax, int|float $ay, int|float $bx, int|float $by): int|float
    {
        return $ax * $by - $ay * $bx;
    }

    private static function sign(int|float $n): int
    {
        return $n > 0 ? 1 : ($n < 0 ? -1 : 0);
    }

    private static function orient(array $p, array $q, array $r): int
    {
        return self::sign(self::cross($q[0] - $p[0], $q[1] - $p[1], $r[0] - $p[0], $r[1] - $p[1]));
    }

    private static function samePt(array $p, array $q): bool
    {
        return $p[0] === $q[0] && $p[1] === $q[1];
    }

    private static function onSegment(array $p, array $q, array $r): bool
    {
        return min($p[0], $q[0]) <= $r[0] && $r[0] <= max($p[0], $q[0]) && min($p[1], $q[1]) <= $r[1] && $r[1] <= max($p[1], $q[1]);
    }

    // ------------------------------------------------------------------ Géométrie

    public static function segmentsTouch(array $p1, array $p2, array $p3, array $p4): bool
    {
        $o1 = self::orient($p1, $p2, $p3);
        $o2 = self::orient($p1, $p2, $p4);
        $o3 = self::orient($p3, $p4, $p1);
        $o4 = self::orient($p3, $p4, $p2);
        if ($o1 !== $o2 && $o3 !== $o4) {
            return true;
        }

        return ($o1 === 0 && self::onSegment($p1, $p2, $p3))
            || ($o2 === 0 && self::onSegment($p1, $p2, $p4))
            || ($o3 === 0 && self::onSegment($p3, $p4, $p1))
            || ($o4 === 0 && self::onSegment($p3, $p4, $p2));
    }

    public static function segmentsCross(array $p1, array $p2, array $p3, array $p4): bool
    {
        $o1 = self::orient($p1, $p2, $p3);
        $o2 = self::orient($p1, $p2, $p4);
        $o3 = self::orient($p3, $p4, $p1);
        $o4 = self::orient($p3, $p4, $p2);

        return $o1 !== 0 && $o2 !== 0 && $o3 !== 0 && $o4 !== 0 && $o1 !== $o2 && $o3 !== $o4;
    }

    /** Double de l'aire signée (formule du lacet). */
    public static function area2Signed(array $points): int
    {
        $s = 0;
        $n = count($points);
        for ($i = 0; $i < $n; $i++) {
            $p = $points[$i];
            $q = $points[($i + 1) % $n];
            $s += $p[0] * $q[1] - $q[0] * $p[1];
        }

        return $s;
    }

    public static function area2(array $points): int
    {
        return abs(self::area2Signed($points));
    }

    public static function isSimplePolygon(array $points): bool
    {
        $n = count($points);
        if ($n < 3) {
            return false;
        }
        for ($i = 0; $i < $n; $i++) {
            if (self::samePt($points[$i], $points[($i + 1) % $n])) {
                return false;
            }
        }
        for ($i = 0; $i < $n; $i++) {
            $p = $points[$i];
            $q = $points[($i + 1) % $n];
            $r = $points[($i + 2) % $n];
            if (self::orient($p, $q, $r) === 0 && ($q[0] - $p[0]) * ($r[0] - $q[0]) + ($q[1] - $p[1]) * ($r[1] - $q[1]) < 0) {
                return false;
            }
        }
        for ($i = 0; $i < $n; $i++) {
            for ($j = $i + 1; $j < $n; $j++) {
                $adjacent = $j === $i + 1 || ($i === 0 && $j === $n - 1);
                if ($adjacent) {
                    continue;
                }
                if (self::segmentsTouch($points[$i], $points[($i + 1) % $n], $points[$j], $points[($j + 1) % $n])) {
                    return false;
                }
            }
        }

        return true;
    }

    /** 1 : strictement dedans, 0 : sur le bord, -1 : dehors. */
    public static function pointInPolygon(array $pt, array $poly): int
    {
        $n = count($poly);
        $inside = false;
        for ($i = 0; $i < $n; $i++) {
            $a = $poly[$i];
            $b = $poly[($i + 1) % $n];
            if (self::orient($a, $b, $pt) === 0 && self::onSegment($a, $b, $pt)) {
                return 0;
            }
            if (($a[1] > $pt[1]) !== ($b[1] > $pt[1])) {
                $lhs = ($pt[0] - $a[0]) * ($b[1] - $a[1]);
                $rhs = ($b[0] - $a[0]) * ($pt[1] - $a[1]);
                if ($b[1] > $a[1] ? $lhs < $rhs : $lhs > $rhs) {
                    $inside = ! $inside;
                }
            }
        }

        return $inside ? 1 : -1;
    }

    public static function roomsOverlap(array $a, array $b): bool
    {
        $na = count($a);
        $nb = count($b);
        for ($i = 0; $i < $na; $i++) {
            for ($j = 0; $j < $nb; $j++) {
                if (self::segmentsCross($a[$i], $a[($i + 1) % $na], $b[$j], $b[($j + 1) % $nb])) {
                    return true;
                }
            }
        }
        $doubled = static fn (array $poly): array => array_map(static fn (array $p): array => [$p[0] * 2, $p[1] * 2], $poly);
        $mids = static fn (array $poly): array => array_map(static fn (array $p, int $i): array => [$p[0] + $poly[($i + 1) % count($poly)][0], $p[1] + $poly[($i + 1) % count($poly)][1]], $poly, array_keys($poly));
        $a2 = $doubled($a);
        $b2 = $doubled($b);
        foreach ($a2 as $p) {
            if (self::pointInPolygon($p, $b2) === 1) {
                return true;
            }
        }
        foreach ($b2 as $p) {
            if (self::pointInPolygon($p, $a2) === 1) {
                return true;
            }
        }
        foreach ($mids($a) as $m) {
            if (self::pointInPolygon($m, $b2) === 1) {
                return true;
            }
        }
        foreach ($mids($b) as $m) {
            if (self::pointInPolygon($m, $a2) === 1) {
                return true;
            }
        }
        if ($na === $nb && self::area2($a) === self::area2($b)) {
            $keys = array_flip(array_map(static fn (array $p): string => $p[0].','.$p[1], $a));
            $all = true;
            foreach ($b as $p) {
                if (! isset($keys[$p[0].','.$p[1]])) {
                    $all = false;
                    break;
                }
            }
            if ($all) {
                return true;
            }
        }

        return false;
    }

    // ------------------------------------------------------------------ Normalisation

    /**
     * Ne garde que les champs connus d'un plan VALIDE : ce qui est enregistré est exactement ce qui est compris, jamais
     * des données supplémentaires glissées dans la requête.
     *
     * @param  array<string, mixed>  $doc
     * @return array<string, mixed>
     */
    public static function normalize(array $doc): array
    {
        $walls = array_map(static fn (array $w): array => [
            'id' => $w['id'], 'a' => [$w['a'][0], $w['a'][1]], 'b' => [$w['b'][0], $w['b'][1]], 'thickness' => $w['thickness'], 'kind' => $w['kind'],
        ], $doc['walls']);
        $openings = array_map(static function (array $o): array {
            $out = ['id' => $o['id'], 'wallId' => $o['wallId'], 'offset' => $o['offset'], 'width' => $o['width'], 'height' => $o['height'], 'sill' => $o['sill'], 'kind' => $o['kind']];
            if (array_key_exists('label', $o)) {
                $out['label'] = $o['label'];
            }

            return $out;
        }, $doc['openings']);
        $rooms = array_map(static function (array $r): array {
            $out = ['id' => $r['id'], 'name' => $r['name'], 'points' => array_map(static fn (array $p): array => [$p[0], $p[1]], $r['points']), 'height' => $r['height']];
            if (array_key_exists('roomId', $r)) {
                $out['roomId'] = $r['roomId'];
            }

            return $out;
        }, $doc['rooms']);

        return ['walls' => $walls, 'openings' => $openings, 'rooms' => $rooms];
    }

    // ------------------------------------------------------------------ Validation

    /**
     * Liste des erreurs d'un plan (vide : valide). Le plan est une donnée venue du navigateur : rien n'est supposé.
     *
     * @return list<string>
     */
    public static function validate(mixed $doc): array
    {
        $errors = [];
        $push = static function (string $m) use (&$errors): void {
            if (count($errors) < self::MAX_ERRORS) {
                $errors[] = $m;
            }
        };

        if (! self::isObj($doc) || ! isset($doc['walls'], $doc['openings'], $doc['rooms'])
            || ! is_array($doc['walls']) || ! array_is_list($doc['walls'])
            || ! is_array($doc['openings']) || ! array_is_list($doc['openings'])
            || ! is_array($doc['rooms']) || ! array_is_list($doc['rooms'])) {
            return ['Le plan est mal formé.'];
        }
        $walls = $doc['walls'];
        $openings = $doc['openings'];
        $rooms = $doc['rooms'];
        if (count($walls) > self::MAX_WALLS) {
            $push('Trop de murs ('.self::MAX_WALLS.' au plus).');
        }
        if (count($openings) > self::MAX_OPENINGS) {
            $push('Trop d’ouvertures ('.self::MAX_OPENINGS.' au plus).');
        }
        if (count($rooms) > self::MAX_ROOMS) {
            $push('Trop de pièces ('.self::MAX_ROOMS.' au plus).');
        }
        if ($errors !== []) {
            return $errors;
        }

        $idOk = static function (mixed $v, array &$seen): bool {
            if (! is_string($v) || preg_match('/^[A-Za-z0-9_-]{1,40}$/D', $v) !== 1 || isset($seen[$v])) {
                return false;
            }
            $seen[$v] = true;

            return true;
        };

        // --- Murs
        $wallById = [];
        $wallSeen = [];
        foreach ($walls as $raw) {
            if (! self::isObj($raw)) {
                $push('Un mur est mal formé.');

                continue;
            }
            if (! $idOk($raw['id'] ?? null, $wallSeen) || ! array_key_exists('id', $raw)) {
                $push('Identifiant de mur invalide ou en double ('.self::jsString($raw['id'] ?? null, array_key_exists('id', $raw)).').');

                continue;
            }
            $id = $raw['id'];
            if (! self::validPoint($raw['a'] ?? null) || ! self::validPoint($raw['b'] ?? null)) {
                $push("Mur {$id} : coordonnées invalides (entiers en millimètres, à 200 m au plus de l’origine).");

                continue;
            }
            if (self::dist($raw['a'], $raw['b']) < self::MIN_WALL) {
                $push("Mur {$id} : longueur inférieure à ".self::MIN_WALL.' mm.');
            }
            $t = $raw['thickness'] ?? null;
            if (! is_int($t) || $t < self::MIN_THICKNESS || $t > self::MAX_THICKNESS) {
                $push("Mur {$id} : épaisseur invalide (".self::MIN_THICKNESS.' à '.self::MAX_THICKNESS.' mm).');
            }
            if (! is_string($raw['kind'] ?? null) || ! in_array($raw['kind'], self::WALL_KINDS, true)) {
                $push("Mur {$id} : type invalide.");
            }
            $wallById[$id] = $raw;
        }

        // Deux murs superposés doubleraient les longueurs et les ouvertures.
        $wallList = array_values($wallById);
        $nw = count($wallList);
        for ($i = 0; $i < $nw; $i++) {
            for ($j = $i + 1; $j < $nw; $j++) {
                $p = $wallList[$i];
                $q = $wallList[$j];
                $lp = self::dist($p['a'], $p['b']);
                if ($lp < self::MIN_WALL || self::dist($q['a'], $q['b']) < self::MIN_WALL) {
                    continue;
                }
                $dx = $p['b'][0] - $p['a'][0];
                $dy = $p['b'][1] - $p['a'][1];
                if (self::cross($dx, $dy, $q['b'][0] - $q['a'][0], $q['b'][1] - $q['a'][1]) !== 0) {
                    continue;
                }
                if (self::cross($dx, $dy, $q['a'][0] - $p['a'][0], $q['a'][1] - $p['a'][1]) !== 0) {
                    continue;
                }
                $t1 = (($q['a'][0] - $p['a'][0]) * $dx + ($q['a'][1] - $p['a'][1]) * $dy) / $lp;
                $t2 = (($q['b'][0] - $p['a'][0]) * $dx + ($q['b'][1] - $p['a'][1]) * $dy) / $lp;
                if (min($lp, max($t1, $t2)) - max(0, min($t1, $t2)) > self::MIN_OVERLAP) {
                    $push("Les murs {$p['id']} et {$q['id']} se superposent.");
                }
            }
        }

        // --- Ouvertures
        $openingSeen = [];
        $byWall = [];
        foreach ($openings as $raw) {
            if (! self::isObj($raw)) {
                $push('Une ouverture est mal formée.');

                continue;
            }
            if (! $idOk($raw['id'] ?? null, $openingSeen)) {
                $push('Identifiant d’ouverture invalide ou en double ('.self::jsString($raw['id'] ?? null, array_key_exists('id', $raw)).').');

                continue;
            }
            $id = $raw['id'];
            $wall = is_string($raw['wallId'] ?? null) ? ($wallById[$raw['wallId']] ?? null) : null;
            if ($wall === null) {
                $push("Ouverture {$id} : mur introuvable.");

                continue;
            }
            if (! is_string($raw['kind'] ?? null) || ! in_array($raw['kind'], self::OPENING_KINDS, true)) {
                $push("Ouverture {$id} : type invalide.");
            }
            $width = $raw['width'] ?? null;
            $height = $raw['height'] ?? null;
            $sill = $raw['sill'] ?? null;
            $offset = $raw['offset'] ?? null;
            if (! is_int($width) || ! is_int($height) || ! is_int($sill) || $width < self::MIN_OPENING_WIDTH || $width > self::MAX_OPENING_WIDTH
                || $height < self::MIN_OPENING_HEIGHT || $height > self::MAX_OPENING_HEIGHT || $sill < 0 || $sill > self::MAX_SILL) {
                $push("Ouverture {$id} : dimensions invalides (largeur ".self::MIN_OPENING_WIDTH.' à '.self::MAX_OPENING_WIDTH.' mm, hauteur '.self::MIN_OPENING_HEIGHT.' à '.self::MAX_OPENING_HEIGHT.' mm, allège 0 à '.self::MAX_SILL.' mm).');

                continue;
            }
            if (! is_int($offset) || $offset < 0) {
                $push("Ouverture {$id} : position invalide.");

                continue;
            }
            if ($offset + $width > self::dist($wall['a'], $wall['b'])) {
                $push("Ouverture {$id} : dépasse du mur {$wall['id']}.");

                continue;
            }
            if (array_key_exists('label', $raw) && (! is_string($raw['label']) || mb_strlen($raw['label'], 'UTF-8') > 100)) {
                $push("Ouverture {$id} : libellé trop long (100 caractères au plus).");
            }
            foreach ($byWall[$wall['id']] ?? [] as $other) {
                if ($offset < $other['offset'] + $other['width'] && $other['offset'] < $offset + $width) {
                    $push("Ouverture {$id} : chevauche l’ouverture {$other['id']}.");
                }
            }
            $byWall[$wall['id']][] = $raw;
        }

        // --- Pièces
        $roomSeen = [];
        $linked = [];
        $valid = [];
        foreach ($rooms as $raw) {
            if (! self::isObj($raw)) {
                $push('Une pièce est mal formée.');

                continue;
            }
            if (! $idOk($raw['id'] ?? null, $roomSeen)) {
                $push('Identifiant de pièce invalide ou en double ('.self::jsString($raw['id'] ?? null, array_key_exists('id', $raw)).').');

                continue;
            }
            $id = $raw['id'];
            $name = $raw['name'] ?? null;
            if (! is_string($name) || mb_strlen($name, 'UTF-8') < 1 || mb_strlen($name, 'UTF-8') > self::MAX_NAME_LENGTH || preg_match('/^[ \t\r\n]*$/D', $name) === 1) {
                $push("Pièce {$id} : nom manquant ou trop long (1 à ".self::MAX_NAME_LENGTH.' caractères).');

                continue;
            }
            $points = $raw['points'] ?? null;
            if (! is_array($points) || ! array_is_list($points) || count($points) < 3 || count($points) > self::MAX_ROOM_POINTS) {
                $push("Pièce {$id} : au moins 3 points (".self::MAX_ROOM_POINTS.' au plus).');

                continue;
            }
            $pointsOk = true;
            foreach ($points as $p) {
                if (! self::validPoint($p)) {
                    $pointsOk = false;
                    break;
                }
            }
            if (! $pointsOk) {
                $push("Pièce {$id} : coordonnées invalides (entiers en millimètres, à 200 m au plus de l’origine).");

                continue;
            }
            if (! self::isSimplePolygon($points)) {
                $push("Pièce {$id} : polygone invalide (points confondus, côtés qui se croisent ou se superposent).");

                continue;
            }
            if (self::area2($points) < self::MIN_ROOM_AREA2) {
                $push("Pièce {$id} : surface inférieure à 0,5 m².");

                continue;
            }
            $h = $raw['height'] ?? null;
            if (! is_int($h) || $h < self::MIN_ROOM_HEIGHT || $h > self::MAX_ROOM_HEIGHT) {
                $push("Pièce {$id} : hauteur invalide (".self::MIN_ROOM_HEIGHT.' à '.self::MAX_ROOM_HEIGHT.' mm).');

                continue;
            }
            if (array_key_exists('roomId', $raw)) {
                $rid = $raw['roomId'];
                if (! is_string($rid) || preg_match('/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/D', $rid) !== 1) {
                    $push("Pièce {$id} : lien vers une pièce du projet invalide.");

                    continue;
                }
                if (isset($linked[strtolower($rid)])) {
                    $push("Pièce {$id} : la même pièce du projet est liée deux fois.");

                    continue;
                }
                $linked[strtolower($rid)] = true;
            }
            $valid[] = $raw;
        }
        $nv = count($valid);
        for ($i = 0; $i < $nv; $i++) {
            for ($j = $i + 1; $j < $nv; $j++) {
                if (self::roomsOverlap($valid[$i]['points'], $valid[$j]['points'])) {
                    $push("Les pièces {$valid[$i]['id']} et {$valid[$j]['id']} se chevauchent.");
                }
            }
        }

        return $errors;
    }

    // ------------------------------------------------------------------ Métré

    private static function m2(float|int $mm2): float
    {
        return self::round3($mm2 / 1000000);
    }

    /**
     * Surfaces, périmètres et surfaces de murs nettes des ouvertures. À n'appeler que sur un plan VALIDE.
     *
     * @param  array<string, mixed>  $doc
     * @return array<string, mixed>
     */
    public static function metrics(array $doc): array
    {
        $rooms = [];
        foreach ($doc['rooms'] as $room) {
            $pts = $room['points'];
            $n = count($pts);
            $perimeter = 0.0;
            $openingsMm2 = 0.0;
            $openEdges = 0;

            for ($i = 0; $i < $n; $i++) {
                $p = $pts[$i];
                $q = $pts[($i + 1) % $n];
                $dx = $q[0] - $p[0];
                $dy = $q[1] - $p[1];
                $len = sqrt($dx * $dx + $dy * $dy);
                $perimeter += $len;
                $covered = [];

                foreach ($doc['walls'] as $w) {
                    $wx = $w['b'][0] - $w['a'][0];
                    $wy = $w['b'][1] - $w['a'][1];
                    if (self::cross($dx, $dy, $wx, $wy) !== 0) {
                        continue;
                    }
                    $wl = sqrt($wx * $wx + $wy * $wy);
                    $d = abs(self::cross($wx, $wy, $p[0] - $w['a'][0], $p[1] - $w['a'][1])) / $wl;
                    if ($d > $w['thickness'] / 2 + self::ADJACENT_TOLERANCE) {
                        continue;
                    }
                    $tA = (($w['a'][0] - $p[0]) * $dx + ($w['a'][1] - $p[1]) * $dy) / $len;
                    $tB = (($w['b'][0] - $p[0]) * $dx + ($w['b'][1] - $p[1]) * $dy) / $len;
                    $lo = max(0, min($tA, $tB));
                    $hi = min($len, max($tA, $tB));
                    if ($hi - $lo <= self::MIN_OVERLAP) {
                        continue;
                    }
                    $covered[] = [$lo, $hi];

                    $dir = $wx * $dx + $wy * $dy > 0 ? 1 : -1;
                    foreach ($doc['openings'] as $o) {
                        if ($o['wallId'] !== $w['id']) {
                            continue;
                        }
                        $t1 = $tA + $dir * $o['offset'];
                        $t2 = $tA + $dir * ($o['offset'] + $o['width']);
                        $a = max(min($t1, $t2), $lo);
                        $b = min(max($t1, $t2), $hi);
                        if ($b - $a <= 0) {
                            continue;
                        }
                        $effective = max(0, min($o['sill'] + $o['height'], $room['height']) - $o['sill']);
                        $openingsMm2 += ($b - $a) * $effective;
                    }
                }

                usort($covered, static fn (array $x, array $y): int => $x[0] <=> $y[0]);
                $union = 0.0;
                $curLo = 0;
                $curHi = -1;
                $started = false;
                foreach ($covered as [$lo, $hi]) {
                    if (! $started) {
                        $curLo = $lo;
                        $curHi = $hi;
                        $started = true;
                    } elseif ($lo <= $curHi) {
                        $curHi = max($curHi, $hi);
                    } else {
                        $union += $curHi - $curLo;
                        $curLo = $lo;
                        $curHi = $hi;
                    }
                }
                if ($started) {
                    $union += $curHi - $curLo;
                }
                if ($union < $len - self::COVER_TOLERANCE) {
                    $openEdges++;
                }
            }

            $areaMm2 = self::area2($pts) / 2;
            $grossMm2 = $perimeter * $room['height'];
            $entry = [
                'id' => $room['id'],
                'name' => $room['name'],
            ];
            if (array_key_exists('roomId', $room)) {
                $entry['roomId'] = $room['roomId'];
            }
            $rooms[] = $entry + [
                'areaM2' => self::m2($areaMm2),
                'perimeterM' => self::round3(self::roundInt($perimeter) / 1000),
                'heightM' => self::round3($room['height'] / 1000),
                'volumeM3' => self::round3(($areaMm2 * $room['height']) / 1000000000),
                'wallGrossM2' => self::m2($grossMm2),
                'openingsM2' => self::m2($openingsMm2),
                'wallNetM2' => self::m2($grossMm2 - $openingsMm2),
                'openEdges' => $openEdges,
            ];
        }

        $exterior = 0.0;
        $interior = 0.0;
        foreach ($doc['walls'] as $w) {
            if ($w['kind'] === 'exterior') {
                $exterior += self::dist($w['a'], $w['b']);
            } else {
                $interior += self::dist($w['a'], $w['b']);
            }
        }
        $count = static fn (string $kind): int => count(array_filter($doc['openings'], static fn (array $o): bool => $o['kind'] === $kind));
        $sum = static fn (string $key): float => self::round3(array_reduce($rooms, static fn (float|int $s, array $r): float|int => $s + $r[$key], 0));

        return [
            'rooms' => $rooms,
            'totals' => ['areaM2' => $sum('areaM2'), 'volumeM3' => $sum('volumeM3'), 'wallNetM2' => $sum('wallNetM2'), 'openingsM2' => $sum('openingsM2')],
            'walls' => ['exteriorLengthM' => self::round3(self::roundInt($exterior) / 1000), 'interiorLengthM' => self::round3(self::roundInt($interior) / 1000)],
            'openings' => ['doors' => $count('door'), 'windows' => $count('window'), 'others' => $count('other')],
        ];
    }
}
