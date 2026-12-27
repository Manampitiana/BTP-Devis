<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// Sauvegarde quotidienne (cahier des charges, 15). Elle ne se lance que si le planificateur du système appelle
// « php artisan schedule:run » chaque minute (cron sous Linux, Planificateur de tâches sous Windows) : voir docs/SAUVEGARDE.md.
Schedule::command('btp:backup')
    ->dailyAt((string) config('btp.backup.time', '02:00'))
    ->timezone((string) config('btp.timezone', 'Indian/Antananarivo'))
    ->withoutOverlapping();
