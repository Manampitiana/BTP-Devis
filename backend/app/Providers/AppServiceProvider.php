<?php

namespace App\Providers;

use App\Services\BackupService;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        $this->app->bind(BackupService::class, static fn($app) : BackupService => new BackupService((array) $app['config']->get('btp.backup')));
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        //
    }
}
