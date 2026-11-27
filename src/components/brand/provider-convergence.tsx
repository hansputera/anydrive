import { cn } from '@/lib/utils';

const PROVIDERS = [
  { label: 'Cloudflare R2', short: 'R2', color: 'var(--provider-r2)', y: 30, delay: '0ms', lineDelay: '100ms' },
  { label: 'AWS S3', short: 'S3', color: 'var(--provider-s3)', y: 70, delay: '90ms', lineDelay: '220ms' },
  { label: 'MinIO', short: 'MinIO', color: 'var(--provider-minio)', y: 110, delay: '180ms', lineDelay: '340ms' },
] as const;

export function ProviderConvergence({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 340 140"
      role="img"
      aria-label="Cloudflare R2, AWS S3, and MinIO merge into one AnyDrive folder"
      className={cn('h-auto w-full overflow-visible', className)}
    >
      {PROVIDERS.map((provider) => (
        <path
          key={`line-${provider.short}`}
          d={`M80 ${provider.y} C 140 ${provider.y}, 150 70, 226 70`}
          pathLength={1}
          fill="none"
          stroke={provider.color}
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeOpacity="0.8"
          className="motion-convergence-line"
          style={{ animationDelay: provider.lineDelay }}
        />
      ))}

      {PROVIDERS.map((provider) => (
        <g
          key={provider.short}
          className="motion-convergence-node"
          style={{ animationDelay: provider.delay }}
        >
          <rect
            x="0"
            y={provider.y - 14}
            width="80"
            height="28"
            rx="9"
            fill="white"
            fillOpacity="0.08"
            stroke="white"
            strokeOpacity="0.24"
          />
          <circle cx="14" cy={provider.y} r="3.2" fill={provider.color} />
          <text x="24" y={provider.y + 3.5} fill="white" fontSize="10" fontWeight="500">
            {provider.short}
          </text>
          <title>{provider.label}</title>
        </g>
      ))}

      <g className="motion-convergence-destination" style={{ animationDelay: '720ms' }}>
        <rect
          x="230"
          y="24"
          width="92"
          height="92"
          rx="16"
          fill="white"
          fillOpacity="0.1"
          stroke="white"
          strokeOpacity="0.28"
        />
        <g transform="translate(251 40)">
          <path
            d="M0 6a6 6 0 0 1 6-6h13l5 6h18a6 6 0 0 1 6 6v21a6 6 0 0 1-6 6H6a6 6 0 0 1-6-6V6Z"
            fill="white"
            fillOpacity="0.96"
          />
          <path d="M0 14h48v19a6 6 0 0 1-6 6H6a6 6 0 0 1-6-6V14Z" fill="#8ab4f8" />
          <path d="M17 35a7 7 0 0 1 6.8-7 8.6 8.6 0 0 1 16.4 2.4A5.6 5.6 0 0 1 37 41H24a7 7 0 0 1-7-6Z" fill="white" />
        </g>
        <text x="276" y="104" textAnchor="middle" fill="white" fontSize="10" fontWeight="500">
          One drive
        </text>
      </g>
    </svg>
  );
}
