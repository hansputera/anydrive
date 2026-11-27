import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import { ZodError } from 'zod';
import { requireApiUser, UnauthorizedError, type SessionUser } from '@/lib/auth/server';

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function errorResponse(error: unknown): NextResponse {
  if (error instanceof UnauthorizedError) {
    return NextResponse.json({ error: { code: 'UNAUTHORIZED', message: error.message } }, { status: 401 });
  }
  if (error instanceof ApiError) {
    return NextResponse.json(
      { error: { code: error.code, message: error.message, details: error.details } },
      { status: error.status },
    );
  }
  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        error: {
          code: 'VALIDATION',
          message: 'Check the highlighted fields.',
          details: error.flatten(),
        },
      },
      { status: 400 },
    );
  }
  const message = error instanceof Error ? error.message : 'Unexpected error';
  if (message.includes('Firebase Admin is not configured')) {
    return NextResponse.json(
      { error: { code: 'AUTH_NOT_CONFIGURED', message } },
      { status: 503 },
    );
  }
  console.error('[api]', message);
  return NextResponse.json(
    { error: { code: 'INTERNAL', message: 'Something went wrong. Please try again.' } },
    { status: 500 },
  );
}

export function assertCanManageProviders(user: SessionUser): void {
  if (!user.canManageProviders) {
    throw new ApiError(403, 'PROVIDER_ADMIN_REQUIRED', 'Only workspace administrators can manage storage providers.');
  }
}

export function assertSameOrigin(req: NextRequest | Request): void {
  if (req.method === 'GET' || req.method === 'HEAD') return;
  const origin = req.headers.get('origin');
  const expected = new URL(req.url).origin;
  const configured = process.env.NEXT_PUBLIC_APP_URL;
  if (!origin || (origin !== expected && origin !== configured)) {
    throw new ApiError(403, 'CSRF', 'This request could not be verified.');
  }
}

type RouteContext<T = Record<string, string | string[]>> = { params: Promise<T> };

export function protectedRoute<T = Record<string, string | string[]>>(
  handler: (req: NextRequest, user: SessionUser, context: RouteContext<T>) => Promise<Response>,
) {
  return async (req: NextRequest, context: RouteContext<T>): Promise<Response> => {
    try {
      assertSameOrigin(req);
      const user = await requireApiUser(req);
      const response = await handler(req, user, context);
      if (!response.headers.has('Cache-Control')) response.headers.set('Cache-Control', 'no-store');
      return response;
    } catch (error) {
      return errorResponse(error);
    }
  };
}

export function publicRoute<T = Record<string, string | string[]>>(
  handler: (req: NextRequest, context: RouteContext<T>) => Promise<Response>,
) {
  return async (req: NextRequest, context: RouteContext<T>): Promise<Response> => {
    try {
      const response = await handler(req, context);
      if (!response.headers.has('Cache-Control')) response.headers.set('Cache-Control', 'no-store');
      return response;
    } catch (error) {
      return errorResponse(error);
    }
  };
}

export function jsonOk<T>(data: T, init?: ResponseInit): NextResponse {
  return NextResponse.json(data, { ...init, headers: { 'Cache-Control': 'no-store', ...(init?.headers ?? {}) } });
}
