import type { Metadata } from 'next';
import { PublicSharePage } from '@/components/share/public-share-page';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Shared item · AnyDrive',
  robots: { index: false, follow: false },
};

export default async function SharePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <PublicSharePage token={token} />;
}
