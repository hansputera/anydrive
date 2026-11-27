import 'server-only';
import { NextResponse } from 'next/server';
import { ApiError, protectedRoute } from '@/lib/auth/api';
import { getOwnedShare, revokeShare, updateShare } from '@/lib/shares';
import { updateShareSchema } from '@/lib/validation/shares';

export const runtime = 'nodejs';

export const PATCH = protectedRoute<{ id: string }>(async (req, user, context) => {
  const { id } = await context.params;
  const body = updateShareSchema.parse(await req.json());
  return NextResponse.json({
    share: await updateShare(user.uid, id, {
      access: body.access,
      role: body.role,
      allowedEmails: body.allowedEmails,
      recipients: body.recipients,
      expiresInSeconds: body.expiresInSeconds,
    }),
  });
});

export const DELETE = protectedRoute<{ id: string }>(async (_req, user, context) => {
  const { id } = await context.params;
  if (!(await getOwnedShare(user.uid, id))) throw new ApiError(404, 'NOT_FOUND', 'Share not found.');
  await revokeShare(user.uid, id);
  return NextResponse.json({ ok: true });
});
