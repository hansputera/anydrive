import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import { assertSameOrigin, publicRoute } from '@/lib/auth/api';
import { completeUploadSchema } from '@/lib/validation/upload';
import { authorizeShareRequest } from '@/lib/shares';
import { completeMultipartUpload } from '@/lib/upload/pipeline';

export const runtime = 'nodejs';
export const maxDuration = 60;

export const POST = publicRoute<{ token: string }>(async (req: NextRequest, context) => {
  assertSameOrigin(req);
  const { token } = await context.params;
  const { share } = await authorizeShareRequest(req, token, { requireEditor: true });
  const body = completeUploadSchema.parse(await req.json());
  return NextResponse.json(await completeMultipartUpload(share.ownerUid, body, share.id));
});
