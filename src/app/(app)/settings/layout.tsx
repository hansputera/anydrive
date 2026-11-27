import { redirect } from 'next/navigation';
import { requirePageUser } from '@/lib/auth/server';
import { SettingsNav } from '@/components/settings/settings-nav';

export const dynamic = 'force-dynamic';

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePageUser();
  if (!user.canManageProviders) redirect('/drive');
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <SettingsNav />
      {children}
    </div>
  );
}
