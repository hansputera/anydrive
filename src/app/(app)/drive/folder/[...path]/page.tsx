import { notFound } from 'next/navigation';
import { DriveBrowser } from '@/components/drive/drive-browser';

export const dynamic = 'force-dynamic';

export default async function FolderPage({ params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  if (!Array.isArray(path) || !path.length) notFound();
  let decoded: string[];
  try {
    decoded = path.map((segment) => decodeURIComponent(segment));
  } catch {
    notFound();
  }
  if (
    decoded.some(
      (segment) =>
        !segment ||
        segment === '.' ||
        segment === '..' ||
        segment.includes('/') ||
        segment.includes('\\') ||
        /[\u0000-\u001f\u007f]/.test(segment),
    )
  ) {
    notFound();
  }
  return <DriveBrowser path={`${decoded.join('/')}/`} />;
}
