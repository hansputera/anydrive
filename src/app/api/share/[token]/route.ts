import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import { ApiError, publicRoute } from '@/lib/auth/api';
import { optionalApiUser } from '@/lib/auth/server';
import { listUnified } from '@/lib/s3/unified';
import { normalizeFolderPath, PathError } from '@/lib/s3/paths';
import { selectUploadProvider } from '@/lib/upload/routing';
import {
  authorizeShare,
  getSharedFileEntry,
  resolveShareToken,
  shareSubpath,
  toPublicView,
} from '@/lib/shares';

export const runtime = 'nodejs';

export const GET = publicRoute<{ token: string }>(async (req: NextRequest, context) => {
  const { token } = await context.params;
  const share = await resolveShareToken(token);
  if (!share) throw new ApiError(404, 'SHARE_NOT_FOUND', 'This share link is invalid or expired.');
  const user = await optionalApiUser(req);
  const authorization = authorizeShare(share, user);
  if (!authorization.ok) {
    if (authorization.requiresAuth) {
      return NextResponse.json({ requiresAuth: true, share: toPublicView(share) });
    }
    throw new ApiError(403, 'SHARE_ACCESS_DENIED', authorization.reason, {
      signedInAs: user?.email ?? null,
    });
  }

  const url = new URL(req.url);
  const publicShare = toPublicView(share);
  if (share.kind === 'file') {
    const entry = await getSharedFileEntry(share);
    return NextResponse.json({
      share: publicShare,
      file: entry,
      canUpload: false,
      uploadUnavailableReason: 'This link shares a single file.',
    });
  }

  let relative = '';
  try {
    relative = normalizeFolderPath(url.searchParams.get('path') ?? '');
  } catch (error) {
    if (error instanceof PathError) throw new ApiError(400, error.code, error.message);
    throw error;
  }
  const fullPath = shareSubpath(share, relative);
  const cursor = url.searchParams.get('cursor');
  const refresh = url.searchParams.get('refresh') === '1';
  const listing = await listUnified(share.ownerUid, fullPath, cursor, refresh);
  const editor = authorization.role === 'editor';
  let uploadUnavailableReason: string | null = 'This shared folder is view-only.';
  if (editor) {
    const availability = await selectUploadProvider(share.ownerUid, { sizeBytes: 0, estimatedClassAOps: 1 });
    uploadUnavailableReason = availability.availability.canUpload ? null : availability.availability.reason;
  }
  const segments = relative ? relative.slice(0, -1).split('/') : [];
  return NextResponse.json({
    share: publicShare,
    path: relative,
    segments,
    entries: listing.entries,
    nextCursor: listing.nextCursor,
    providerErrors: listing.providerErrors,
    canUpload: editor && !uploadUnavailableReason,
    uploadUnavailableReason,
  });
});
