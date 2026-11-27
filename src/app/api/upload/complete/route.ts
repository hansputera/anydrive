import 'server-only';
import { NextResponse } from 'next/server';
import { protectedRoute } from '@/lib/auth/api';
import { completeUploadSchema } from '@/lib/validation/upload';
import { completeMultipartUpload } from '@/lib/upload/pipeline';

export const runtime = 'nodejs';
export const maxDuration = 60;

export const POST = protectedRoute(async (req, user) => {
  const body = completeUploadSchema.parse(await req.json());
  return NextResponse.json(await completeMultipartUpload(user.uid, body));
});
