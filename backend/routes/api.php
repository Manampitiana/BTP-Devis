<?php

declare(strict_types=1);

use App\Http\Controllers\Api\AttachmentController;
use App\Http\Controllers\Api\ProjectFileController;
use App\Http\Controllers\Api\PasswordResetController;
use App\Http\Controllers\Api\AuditEventController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\ClientController;
use App\Http\Controllers\Api\EstimateController;
use App\Http\Controllers\Api\ExpenseController;
use App\Http\Controllers\Api\InvoiceController;
use App\Http\Controllers\Api\MaterialController;
use App\Http\Controllers\Api\MetreLineController;
use App\Http\Controllers\Api\ProjectController;
use App\Http\Controllers\Api\StructureController;
use App\Http\Controllers\Api\SupplierController;
use App\Http\Controllers\Api\UserController;
use App\Http\Controllers\Api\LaborRateController;
use App\Http\Controllers\Api\OrganizationController;
use App\Http\Controllers\Api\PlanController;
use App\Http\Controllers\Api\WorkCategoryController;
use App\Http\Controllers\Api\WorkItemController;
use App\Http\Middleware\EnsurePasswordIsChanged;
use App\Http\Middleware\EnsureUserIsActive;
use App\Http\Middleware\ForceJsonResponse;
use App\Http\Middleware\RequirePermission;
use Illuminate\Support\Facades\Route;

// Préfixe /api ajouté par le framework : l'adresse finale est /api/v1/...
Route::prefix('v1')->middleware(ForceJsonResponse::class)->group(function (): void {
    Route::post('auth/login', [AuthController::class, 'login'])->middleware('throttle:20,1');
    Route::post('auth/forgot-password', [PasswordResetController::class, 'request'])->middleware('throttle:5,1,forgot');
    Route::post('auth/reset-password', [PasswordResetController::class, 'reset'])->middleware('throttle:10,1,reset');

    Route::middleware(['auth:sanctum', EnsureUserIsActive::class])->group(function (): void {
        // Toujours accessibles, même avec un mot de passe provisoire.
        Route::post('auth/logout', [AuthController::class, 'logout']);
        Route::get('auth/me', [AuthController::class, 'me']);
        Route::post('auth/password', [AuthController::class, 'changePassword'])->middleware('throttle:10,1');

        // Tout le reste exige un mot de passe déjà personnalisé.
        Route::middleware(EnsurePasswordIsChanged::class)->group(function (): void {
            Route::get('projects/{project}/files', [ProjectFileController::class, 'index']);
            Route::post('projects/{project}/files', [ProjectFileController::class, 'store']);
            Route::get('projects/{project}/files/{file}', [ProjectFileController::class, 'download']);
            Route::delete('projects/{project}/files/{file}', [ProjectFileController::class, 'destroy']);
            Route::get('expenses/{owner}/files', [AttachmentController::class, 'index'])->defaults('kind', 'expense');
            Route::post('expenses/{owner}/files', [AttachmentController::class, 'store'])->defaults('kind', 'expense');
            Route::get('expenses/{owner}/files/{file}', [AttachmentController::class, 'download'])->defaults('kind', 'expense');
            Route::delete('expenses/{owner}/files/{file}', [AttachmentController::class, 'destroy'])->defaults('kind', 'expense');
            Route::get('payments/{owner}/files', [AttachmentController::class, 'index'])->defaults('kind', 'payment');
            Route::post('payments/{owner}/files', [AttachmentController::class, 'store'])->defaults('kind', 'payment');
            Route::get('payments/{owner}/files/{file}', [AttachmentController::class, 'download'])->defaults('kind', 'payment');
            Route::delete('payments/{owner}/files/{file}', [AttachmentController::class, 'destroy'])->defaults('kind', 'payment');
            Route::get('clients', [ClientController::class, 'index']);
            Route::post('clients', [ClientController::class, 'store']);
            Route::get('clients/{client}', [ClientController::class, 'show']);
            Route::put('clients/{client}', [ClientController::class, 'update']);
            Route::patch('clients/{client}/archive', [ClientController::class, 'archive']);

            Route::get('projects', [ProjectController::class, 'index']);
            Route::post('projects', [ProjectController::class, 'store']);
            Route::get('projects/{project}', [ProjectController::class, 'show']);
            Route::put('projects/{project}', [ProjectController::class, 'update']);
            Route::patch('projects/{project}/status', [ProjectController::class, 'setStatus']);

            // Niveaux et pièces (métré) d'un projet.
            Route::get('projects/{project}/structure', [StructureController::class, 'show']);
            Route::post('projects/{project}/levels', [StructureController::class, 'storeLevel']);
            Route::put('levels/{level}', [StructureController::class, 'updateLevel']);
            Route::delete('levels/{level}', [StructureController::class, 'destroyLevel']);
            Route::post('projects/{project}/rooms', [StructureController::class, 'storeRoom']);
            Route::put('rooms/{room}', [StructureController::class, 'updateRoom']);
            Route::delete('rooms/{room}', [StructureController::class, 'destroyRoom']);

            // Plan d'un niveau : le serveur valide le dessin et calcule les surfaces ; historique des révisions.
            Route::get('levels/{level}/plan', [PlanController::class, 'show']);
            Route::put('levels/{level}/plan', [PlanController::class, 'save']);
            Route::get('levels/{level}/plan/revisions', [PlanController::class, 'revisions']);
            Route::get('levels/{level}/plan/revisions/{revision}', [PlanController::class, 'revision']);

            // Lignes de métré : le résultat est calculé par le serveur.
            Route::get('projects/{project}/metre-lines', [MetreLineController::class, 'index'])
                ->middleware(RequirePermission::class.':consulter,metre');
            // Création et modification : le droit est vérifié par la FormRequest (avant la validation).
            Route::post('projects/{project}/metre-lines', [MetreLineController::class, 'store']);
            Route::put('metre-lines/{line}', [MetreLineController::class, 'update']);
            Route::delete('metre-lines/{line}', [MetreLineController::class, 'destroy']);

            // Devis : lecture pour tout profil qui consulte les devis (le compte « client » ne voit que les versions
            // émises de ses projets). Le droit précis des autres actions est vérifié par la FormRequest ou le contrôleur.
            Route::middleware(RequirePermission::class.':consulter,estimates')->group(function (): void {
                Route::get('estimates', [EstimateController::class, 'index']);
                Route::get('estimates/{estimate}', [EstimateController::class, 'show']);
                Route::patch('estimates/{estimate}/versions/{version}/status', [EstimateController::class, 'setStatus']);
                Route::post('estimates/{estimate}/versions/{version}/import-metre', [EstimateController::class, 'importMetre']);
            });
            Route::post('estimates', [EstimateController::class, 'store']);
            Route::put('estimates/{estimate}/versions/{version}', [EstimateController::class, 'saveVersion']);
            Route::post('estimates/{estimate}/versions', [EstimateController::class, 'createVersion'])
                ->middleware(RequirePermission::class.':creer,estimates');

            // Factures et paiements : lecture pour tout profil qui consulte les factures (le compte « client » ne voit que
            // les factures émises de ses projets). Le droit précis des autres actions est vérifié par la FormRequest
            // ou le contrôleur.
            Route::middleware(RequirePermission::class.':consulter,invoices')->group(function (): void {
                Route::get('invoices', [InvoiceController::class, 'index']);
                Route::get('invoices/{invoice}', [InvoiceController::class, 'show']);
                Route::post('invoices/{invoice}/emit', [InvoiceController::class, 'emit']);
                Route::post('invoices/{invoice}/cancel', [InvoiceController::class, 'cancel']);
                Route::patch('payments/{payment}/status', [InvoiceController::class, 'setPaymentStatus']);
            });
            Route::post('invoices', [InvoiceController::class, 'store']);
            Route::put('invoices/{invoice}', [InvoiceController::class, 'update']);
            Route::post('invoices/{invoice}/payments', [InvoiceController::class, 'addPayment']);

            // Dépenses réelles et suivi : lecture pour tout profil qui consulte les dépenses ; « créer » et « modifier »
            // sont vérifiés par la FormRequest ou le contrôleur.
            Route::middleware(RequirePermission::class.':consulter,expenses')->group(function (): void {
                Route::get('expenses', [ExpenseController::class, 'indexAll']);
                Route::get('projects/{project}/expenses', [ExpenseController::class, 'index']);
                Route::post('projects/{project}/expenses', [ExpenseController::class, 'store']);
                Route::get('projects/{project}/tracking', [ExpenseController::class, 'tracking']);
                Route::put('expenses/{expense}', [ExpenseController::class, 'update']);
                Route::delete('expenses/{expense}', [ExpenseController::class, 'destroy']);
            });

            // Profil de l'entreprise : lisible par tout compte connecté (en-tête des documents), modifiable par l'administrateur.
            Route::get('organization', [OrganizationController::class, 'show']);
            Route::put('organization', [OrganizationController::class, 'update']);

            // Catalogue : fournisseurs, matériaux et prix datés.
            Route::middleware(RequirePermission::class.':consulter,catalog')->group(function (): void {
                Route::get('suppliers', [SupplierController::class, 'index']);
                Route::get('suppliers/{supplier}', [SupplierController::class, 'show']);
                Route::get('materials', [MaterialController::class, 'index']);
                Route::get('materials/{material}', [MaterialController::class, 'show']);

                Route::get('work-categories', [WorkCategoryController::class, 'index']);
                Route::get('work-items', [WorkItemController::class, 'index']);
                Route::get('work-items/{item}', [WorkItemController::class, 'show']);
                Route::get('labor-rates', [LaborRateController::class, 'index']);
                // Le statut d'une recette : lecture du catalogue exigée ici, « modifier » ou « valider » selon
                // le changement demandé (vérifié par le contrôleur).
                Route::patch('work-items/{item}/recipe-status', [WorkItemController::class, 'setRecipeStatus']);
            });
            Route::middleware(RequirePermission::class.':modifier,catalog')->group(function (): void {
                Route::patch('suppliers/{supplier}/active', [SupplierController::class, 'setActive']);
                Route::patch('materials/{material}/status', [MaterialController::class, 'setStatus']);
                Route::patch('work-categories/{category}/active', [WorkCategoryController::class, 'setActive']);
                Route::patch('work-items/{item}/active', [WorkItemController::class, 'setActive']);
                Route::patch('labor-rates/{rate}/active', [LaborRateController::class, 'setActive']);
            });
            Route::post('work-items/{item}/duplicate', [WorkItemController::class, 'duplicate'])
                ->middleware(RequirePermission::class.':creer,catalog');
            // Création et modification : le droit est vérifié par la FormRequest (avant la validation).
            Route::post('suppliers', [SupplierController::class, 'store']);
            Route::put('suppliers/{supplier}', [SupplierController::class, 'update']);
            Route::post('materials', [MaterialController::class, 'store']);
            Route::put('materials/{material}', [MaterialController::class, 'update']);
            Route::post('materials/{material}/prices', [MaterialController::class, 'addPrice']);

            Route::post('work-categories', [WorkCategoryController::class, 'store']);
            Route::put('work-categories/{category}', [WorkCategoryController::class, 'update']);
            Route::post('work-items', [WorkItemController::class, 'store']);
            Route::put('work-items/{item}', [WorkItemController::class, 'update']);
            Route::put('work-items/{item}/recipe', [WorkItemController::class, 'saveRecipe']);
            Route::post('labor-rates', [LaborRateController::class, 'store']);
            Route::put('labor-rates/{rate}', [LaborRateController::class, 'update']);

            Route::middleware(RequirePermission::class.':administrer,users')->group(function (): void {
                Route::get('users', [UserController::class, 'index']);
                Route::post('users', [UserController::class, 'store']);
                Route::put('users/{user}', [UserController::class, 'update']);
                Route::patch('users/{user}/active', [UserController::class, 'setActive']);
            });

            Route::get('audit-events', [AuditEventController::class, 'index'])
                ->middleware(RequirePermission::class.':consulter,audit');
        });
    });
});
