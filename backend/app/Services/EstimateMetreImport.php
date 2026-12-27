<?php

declare(strict_types=1);

namespace App\Services;

use App\Enums\MeasurementStatus;
use App\Models\MetreLine;
use App\Models\Project;
use App\Models\Room;
use App\Models\WorkItem;
use App\Support\Estimate\RecipePricing;

/**
 * Transforme les lignes de métré utilisables d'un projet en lignes de devis, regroupées par lot. Copie fidèle de
 * sectionsFromMetre (src/lib/estimates.ts) : le serveur est la référence (prix courants, pertes, conversions).
 *
 * Utilisables : mesure validée, ou calculée sur un ouvrage non structurel. Le prix unitaire importé ne couvre QUE
 * les matériaux de la recette : main-d'œuvre, transport et frais s'ajoutent à part. Une recette absente, non validée
 * ou incomplète lève un drapeau « à vérifier » qui bloque l'envoi du devis tant qu'une personne ne l'a pas levé.
 */
final class EstimateMetreImport
{
    /**
     * @param  list<string>  $existing  lignes de métré déjà dans la version
     * @param  string  $asOf  AAAA-MM-JJ : date servant à choisir le prix en vigueur
     * @return array{sections: list<array{name: string, lines: list<array<string, mixed>>}>, imported: int, alreadyImported: int, skipped: list<array{label: string, reason: string}>}
     */
    public function build(Project $project, array $existing, string $asOf): array
    {
        $metreLines = MetreLine::query()->where('project_id', $project->id)->orderBy('created_at')->orderBy('id')->get();
        $items = WorkItem::query()
            ->with(['category', 'components.material.prices'])
            ->whereIn('id', $metreLines->pluck('work_item_id')->unique()->all())
            ->get()
            ->keyBy('id');

        $locations = [];
        foreach (Room::query()->with('level')->where('project_id', $project->id)->get() as $room) {
            $locations[$room->id] = ($room->level->name ?? '').', '.$room->name;
        }

        $known = array_flip($existing);
        /** @var array<string, array{position: int, name: string, lines: list<array<string, mixed>>}> $byCategory */
        $byCategory = [];
        $skipped = [];
        $imported = 0;
        $already = 0;

        foreach ($metreLines as $m) {
            if ($m->status === MeasurementStatus::Rejetee) {
                continue;
            }
            $item = $items->get($m->work_item_id);
            if ($item === null) {
                continue;
            }
            $place = $m->room_id !== null ? ($locations[$m->room_id] ?? null) : null;
            $label = $place !== null ? "{$item->name} ({$place})" : $item->name;

            if (isset($known[$m->id])) {
                $already++;

                continue;
            }
            if ($m->status === MeasurementStatus::Brouillon) {
                $skipped[] = ['label' => $label, 'reason' => 'Mesure en brouillon'];

                continue;
            }
            if ($m->status === MeasurementStatus::AVerifier) {
                $skipped[] = ['label' => $label, 'reason' => 'Mesure à vérifier'];

                continue;
            }
            if ($m->status === MeasurementStatus::Calculee && $item->structural) {
                $skipped[] = ['label' => $label, 'reason' => 'Ouvrage structurel : mesure à valider'];

                continue;
            }

            $cost = $this->cost($item, $asOf);
            $reasons = [];
            if ($item->components->isEmpty()) {
                $reasons[] = 'Aucune recette : prix à saisir';
            } else {
                if ($item->recipe_status->value !== 'validee') {
                    $reasons[] = 'Recette non validée';
                }
                if (! $cost['complete']) {
                    $reasons[] = 'Prix de matériau manquant';
                }
            }

            $line = [
                'code' => $item->code,
                'designation' => $label,
                'unit' => $item->unit->value,
                'quantity' => $m->quantity,
                'unitPrice' => $item->components->isEmpty() ? 0 : $cost['total'],
                'category' => 'materiaux',
                'source' => 'metre',
                'metreLineId' => $m->id,
                'workItemId' => $item->id,
                'flag' => $reasons === [] ? null : implode(' ; ', $reasons),
            ];

            $lot = $item->category;
            $key = $lot->id ?? 'autres';
            $byCategory[$key] ??= [
                'position' => $lot !== null ? $lot->position : 999,
                'name' => $lot !== null ? "{$lot->code}, {$lot->name}" : 'Autres',
                'lines' => [],
            ];
            $byCategory[$key]['lines'][] = $line;
            $imported++;
        }

        uasort($byCategory, static fn (array $a, array $b): int => $a['position'] <=> $b['position']);
        $sections = array_values(array_map(static fn (array $s): array => ['name' => $s['name'], 'lines' => $s['lines']], $byCategory));

        return ['sections' => $sections, 'imported' => $imported, 'alreadyImported' => $already, 'skipped' => $skipped];
    }

    /**
     * Coût des matériaux d'un ouvrage par unité d'ouvrage (recette × prix en vigueur).
     *
     * @return array{total: int, complete: bool}
     */
    private function cost(WorkItem $item, string $asOf): array
    {
        $components = [];
        $materials = [];
        foreach ($item->components as $c) {
            $material = $c->material;
            $components[] = ['materialId' => $c->material_id, 'quantityPerUnit' => $c->quantity_per_unit, 'lossPct' => $c->loss_pct];
            $materials[$c->material_id] = [
                'purchaseUnit' => $material->purchase_unit,
                'useUnit' => $material->use_unit,
                'conversions' => $material->conversions ?? [],
                'prices' => $material->prices->map(static fn ($p): array => [
                    'effectiveDate' => $p->effective_date->toDateString(),
                    'price' => $p->price,
                ])->all(),
            ];
        }
        $cost = RecipePricing::cost($components, $materials, $asOf);

        return ['total' => $cost['total'], 'complete' => $cost['complete']];
    }
}
