import 'server-only';
import { NextResponse } from 'next/server';
import { protectedRoute } from '@/lib/auth/api';
import { getAllTrash } from '@/lib/firestore/trash';

export const runtime = 'nodejs';

export const GET = protectedRoute(async (_req, user) => {
  const records = await getAllTrash(user.uid);
  const totalFiles = records.filter((record) => record.kind === 'file').length;
  const knownBytes = records.reduce((sum, record) => sum + (record.size ?? 0), 0);
  return NextResponse.json({ records, totalFiles, knownBytes });
});
