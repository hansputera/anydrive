import { SettingsNav } from '@/components/settings/settings-nav';

export const dynamic = 'force-dynamic';

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <SettingsNav />
      {children}
    </div>
  );
}
