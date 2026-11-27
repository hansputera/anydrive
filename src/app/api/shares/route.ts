import 'server-only';
import { NextResponse } from 'next/server';
import { protectedRoute } from '@/lib/auth/api';
import { createShare, listOwnedShares, revokeShare } from '@/lib/shares';
import { createSharesSchema } from '@/lib/validation/shares';
import type { ShareView } from '@/types/drive';

export const runtime = 'nodejs';
export const maxDuration = 60;

export const GET = protectedRoute(async (_req, user) => {
  return NextResponse.json({ shares: await listOwnedShares(user.uid) });
});

export const POST = protectedRoute(async (req, user) => {
  const body = createSharesSchema.parse(await req.json());
  const created: ShareView[] = [];
  try {
    for (const target of body.targets) {
      created.push(
        await createShare(user.uid, user, target, {
          access: body.access,
          role: body.role,
          allowedEmails: body.allowedEmails,
          recipients: body.recipients,
          expiresInSeconds: body.expiresInSeconds,
        }),
      );
    }
  } catch (error) {
    for (const share of created) {
      await revokeShare(user.uid, share.id).catch(() => undefined);
    }
    throw error;
  }
  return NextResponse.json({ shares: created }, { status: 201 });
});
