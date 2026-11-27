import { NextResponse } from 'next/server';
import { z } from 'zod';
import { ApiError, assertCanManageProviders, protectedRoute } from '@/lib/auth/api';
import { getAdminDb } from '@/lib/firebase/admin';
import { listProviderConfigs } from '@/lib/firestore/providers';
import { bustUserCache } from '@/lib/cache';

export const runtime = 'nodejs';

const schema = z.object({ ids: z.array(z.string().min(1)).min(1).max(100) });

export const POST = protectedRoute(async (req, user) => {
  assertCanManageProviders(user);
  const { ids } = schema.parse(await req.json());
  const providers = await listProviderConfigs(user.uid, false);
  const configured = new Set(providers.map((provider) => provider.id));
  if (ids.length !== providers.length || new Set(ids).size !== ids.length || ids.some((id) => !configured.has(id))) {
    throw new ApiError(400, 'INVALID_ORDER', 'The provider list is out of date. Refresh and try again.');
  }
  const batch = getAdminDb().batch();
  ids.forEach((id, index) => {
    batch.update(getAdminDb().doc(`users/${user.uid}/providers/${id}`), { priority: index });
  });
  await batch.commit();
  bustUserCache(user.uid);
  return NextResponse.json({ ok: true, ids });
});
