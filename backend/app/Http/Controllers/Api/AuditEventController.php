<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\AuditEventResource;
use App\Models\AuditEvent;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class AuditEventController extends Controller
{
    private const MAX = 500;

    public function index(Request $request): JsonResponse
    {
        $limit = min(max((int) $request->query('limit', self::MAX), 1), self::MAX);

        $events = AuditEvent::query()
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->limit($limit)
            ->get();

        return response()->json(['data' => AuditEventResource::collection($events)->resolve($request)]);
    }
}
