import 'server-only';
import { NextResponse } from 'next/server';
import { ApiError, protectedRoute } from '@/lib/auth/api';
import { listProviderConfigs } from '@/lib/firestore/providers';
import {
  getTrashFileIndex,
  getTrashFolderIndex,
  isFileTrashed,
  isHiddenByFolders,
  assertActive,
} from '@/lib/firestore/trash';
import { getStars, setStar } from '@/lib/firestore/stars';
import { starSchema } from '@/lib/validation/files';
import { bustUserCache } from '@/lib/cache';

export const runtime = 'nodejs';

export const GET = protectedRoute(async (_req, user) => {
  const [stars, providers, folders, fileIndex] = await Promise.all([
    getStars(user.uid),
    listProviderConfigs(user.uid, true),
    getTrashFolderIndex(user.uid),
    getTrashFileIndex(user.uid),
  ]);
  const providerIds = new Set(providers.map((provider) => provider.id));
  const visible = [];
  for (const star of stars) {
    if (isHiddenByFolders(star.path, folders)) continue;
    if (star.kind === 'folder') {
      visible.push(star);
      continue;
    }
    if (!star.providerId || !providerIds.has(star.providerId)) continue;
    if (await isFileTrashed(user.uid, star.providerId, star.path, folders, fileIndex.paths, fileIndex.truncated)) {
      continue;
    }
    visible.push(star);
  }
  return NextResponse.json({ stars: visible });
});

export const POST = protectedRoute(async (req, user) => {
  const body = starSchema.parse(await req.json());
  const target = body.target;
  if (body.starred) {
    if (target.kind === 'file') {
      const providers = await listProviderConfigs(user.uid, true);
      const provider = providers.find((item) => item.id === target.providerId);
      if (!provider) throw new ApiError(404, 'NOT_FOUND', 'Provider not found or disabled.');
      await assertActive(user.uid, provider.id, target.path);
    } else {
      await assertActive(user.uid, undefined, target.path);
    }
  }
  const record = await setStar(user.uid, target, body.starred);
  bustUserCache(user.uid);
  return NextResponse.json({ star: record });
});
