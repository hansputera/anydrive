import { PROVIDER_TYPE_LABEL } from '@/lib/constants';
import { cn } from '@/lib/utils';
import type { ProviderType } from '@/types/provider';

const COLOR: Record<ProviderType, string> = {
  r2: 'var(--provider-r2)',
  s3: 'var(--provider-s3)',
  minio: 'var(--provider-minio)',
  wasabi: 'var(--provider-wasabi)',
  custom: 'var(--provider-custom)',
};

export function ProviderBadge({
  type,
  name,
  compact = false,
  className,
}: {
  type: ProviderType;
  name?: string;
  compact?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1.5 rounded-full bg-surface-alt px-2 py-0.5 text-[11px] font-medium text-muted-foreground',
        className,
      )}
      title={`${name ?? PROVIDER_TYPE_LABEL[type]} · ${PROVIDER_TYPE_LABEL[type]}`}
    >
      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: COLOR[type] }} />
      <span className="truncate">{compact ? PROVIDER_TYPE_LABEL[type] : name ?? PROVIDER_TYPE_LABEL[type]}</span>
    </span>
  );
}

export function ProviderDots({
  types,
  names,
}: {
  types: ProviderType[];
  names: string[];
}) {
  return (
    <span className="inline-flex items-center gap-1" title={names.join(', ')}>
      {types.slice(0, 3).map((type, index) => (
        <span key={`${type}-${index}`} className="h-2 w-2 rounded-full" style={{ background: COLOR[type] }} />
      ))}
      {types.length > 3 && <span className="text-[10px] text-muted-foreground">+{types.length - 3}</span>}
    </span>
  );
}
