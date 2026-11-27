import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import { assertSameOrigin, publicRoute } from '@/lib/auth/api';
import { uploadIdSchema } from '@/lib/validation/upload';
import { authorizeShareRequest } from '@/lib/shares';
import { finalizeSingleUpload } from '@/lib/upload/pipeline';

export const runtime = 'nodejs';

export const POST = publicRoute<{ token: string }>(async (req: NextRequest, context) => {
  assertSameOrigin(req);
  const { token } = await context.params;
  const { share } = await authorizeShareRequest(req, token, { requireEditor: true });
  const body = uploadIdSchema.parse(await req.json());
  return NextResponse.json(await finalizeSingleUpload(share.ownerUid, body, share.id));
});
