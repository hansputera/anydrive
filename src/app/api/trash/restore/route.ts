import 'server-only';
import { NextResponse } from 'next/server';
import { protectedRoute } from '@/lib/auth/api';
import { getAdminDb } from '@/lib/firebase/admin';
import { toTrashRecord } from '@/lib/firestore/trash';
import { bustUserCache } from '@/lib/cache';
import { idsSchema } from '@/lib/validation/files';

export const runtime = 'nodejs';

export const POST = protectedRoute(async (req, user) => {
  const { ids } = idsSchema.parse(await req.json());
  const db = getAdminDb();
  const names: string[] = [];
  for (const id of ids) {
    const ref = db.doc(`users/${user.uid}/trash/${id}`);
    const doc = await ref.get();
    if (!doc.exists) continue;
    names.push(toTrashRecord(doc.id, doc.data() ?? {}).name);
    await ref.delete();
  }
  bustUserCache(user.uid);
  return NextResponse.json({ restored: names });
});
