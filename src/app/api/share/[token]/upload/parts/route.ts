import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import { assertSameOrigin, publicRoute } from '@/lib/auth/api';
import { partsSchema } from '@/lib/validation/upload';
import { authorizeShareRequest } from '@/lib/shares';
import { getUploadPartUrls } from '@/lib/upload/pipeline';

export const runtime = 'nodejs';

export const POST = publicRoute<{ token: string }>(async (req: NextRequest, context) => {
  assertSameOrigin(req);
  const { token } = await context.params;
  const { share } = await authorizeShareRequest(req, token, { requireEditor: true });
  const body = partsSchema.parse(await req.json());
  return NextResponse.json(await getUploadPartUrls(share.ownerUid, body, share.id));
});
