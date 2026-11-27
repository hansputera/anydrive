import 'server-only';
import { NextResponse } from 'next/server';
import { protectedRoute } from '@/lib/auth/api';
import { uploadIdSchema } from '@/lib/validation/upload';
import { finalizeSingleUpload } from '@/lib/upload/pipeline';

export const runtime = 'nodejs';

export const POST = protectedRoute(async (req, user) => {
  const body = uploadIdSchema.parse(await req.json());
  return NextResponse.json(await finalizeSingleUpload(user.uid, body));
});
