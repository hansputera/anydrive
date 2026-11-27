export type ProviderType = 'r2' | 's3' | 'minio' | 'wasabi' | 'custom';

export type ProviderConfig = {
  id: string;
  name: string;
  type: ProviderType;
  endpoint: string;
  region: string;
  bucket: string;
  prefix: string;
  forcePathStyle: boolean;
  enabled: boolean;
  priority: number;
  accessKeyId: string;
  secretCipher: string;
  createdAt: string;
  updatedAt: string;
};

export type ProviderUsage = {
  storageBytes: number | null;
  objectCount: number | null;
  measuredAt: string | null;
  measuring: { bytes: number; count: number } | null;
};

export type R2Status = {
  level: 'ok' | 'warning' | 'paused' | 'exceeded' | 'unmeasured';
  uploadBlocked: boolean;
  storageUnknown: boolean;
  ratios: { storage: number; classA: number; classB: number };
  limits: { storageBytes: number; classA: number; classB: number };
  reason: string | null;
};

export type PublicProvider = Omit<
  ProviderConfig,
  'accessKeyId' | 'secretCipher' | 'createdAt' | 'updatedAt'
> & {
  accessKeyHint: string;
  createdAt: string;
  updatedAt: string;
  usage: ProviderUsage;
  uploadEligible: boolean;
  uploadBlockedReason: string | null;
  r2Status: R2Status | null;
};

export type R2AccountUsage = {
  accountId: string;
  accountHost: string;
  classA: number;
  classB: number;
  storageBytes: number;
  objectCount: number;
  providers: string[];
  level: R2Status['level'];
  ratios: R2Status['ratios'];
  storageMeasuredAt: string | null;
};

export type RoutingConfig = {
  warningPercent: number;
  pausePercent: number;
  r2Limits: { storageBytes: number; classA: number; classB: number };
};

export type UploadAvailability = {
  canUpload: boolean;
  nextProviderId: string | null;
  nextProviderName: string | null;
  reason: string | null;
};

export type ProvidersResponse = {
  providers: PublicProvider[];
  uploadAvailability: UploadAvailability;
  routing: RoutingConfig;
  r2Accounts: R2AccountUsage[];
};

export type ProviderSettingsResponse = ProvidersResponse & {
  canManageProviders: boolean;
};
