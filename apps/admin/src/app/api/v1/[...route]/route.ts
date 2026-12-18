import type { NextRequest } from 'next/server';
import { handleApiRequest } from '@/lib/api-router';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ route: string[] }> };

async function handler(req: NextRequest, context: Ctx): Promise<Response> {
  const { route } = await context.params;
  return handleApiRequest(req, route);
}

export const GET = handler;
export const POST = handler;
export const PATCH = handler;
export const PUT = handler;
export const DELETE = handler;
