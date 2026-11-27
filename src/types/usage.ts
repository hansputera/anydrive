export type UploadMode = 'single' | 'multipart';

export type UploadSession = {
  id: string;
  providerId: string;
  key: string;
  lockId: string;
  s3UploadId: string | null;
  mode: UploadMode;
  size: number;
  contentType: string;
  estimatedClassAOps: number;
  reserved: boolean;
  expiresAt: string;
  updatedAt: string;
  partSize?: number;
  partCount?: number;
  shareId?: string;
  actorUid?: string;
  actorEmail?: string;
  logicalKey?: string;
};

export type InitUploadResponse = {
  uploadId: string;
  mode: UploadMode;
  provider: { id: string; name: string; type: string };
  key: string;
  name: string;
  expiresAt: string;
  url?: string;
  partSize?: number;
  partCount?: number;
};

export type UploadPartUrl = { partNumber: number; url: string };

export type R2UsageDoc = {
  accountId: string;
  accountHost: string;
  month: string;
  classA: number;
  classB: number;
  updatedAt: string;
};
