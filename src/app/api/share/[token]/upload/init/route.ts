import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import { assertSameOrigin, publicRoute } from '@/lib/auth/api';
import { initUploadSchema } from '@/lib/validation/upload';
import { shareSubpath, authorizeShareRequest } from '@/lib/shares';
import { createUploadSession } from '@/lib/upload/pipeline';

export const runtime = 'nodejs';
export const maxDuration = 60;

export const POST = publicRoute<{ token: string }>(async (req: NextRequest, context) => {
  assertSameOrigin(req);
  const { token } = await context.params;
  const { share, user } = await authorizeShareRequest(req, token, { requireEditor: true });
  const raw = initUploadSchema.parse(await req.json());
  const destination = shareSubpath(share, raw.path);
  const result = await createUploadSession(
    share.ownerUid,
    { ...raw, path: destination },
    {
      shareId: share.id,
      ...(user?.uid ? { actorUid: user.uid } : {}),
      ...(user?.email ? { actorEmail: user.email } : {}),
    },
  );
  return NextResponse.json(result);
});
