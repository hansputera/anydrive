import type { ProviderType } from './provider';

export type ProviderRef = { id: string; name: string; type: ProviderType };

export type FileEntry = {
  kind: 'file';
  id: string;
  providerId: string;
  providerName: string;
  providerType: ProviderType;
  key: string;
  name: string;
  parent: string;
  size: number;
  lastModified: string;
  etag: string | null;
  contentType: string | null;
};

export type FolderEntry = {
  kind: 'folder';
  id: string;
  name: string;
  path: string;
  parent: string;
  providerIds: string[];
  providerNames: string[];
  providerTypes: ProviderType[];
  lastModified: string | null;
};

export type DriveEntry = FileEntry | FolderEntry;

export type ProviderFailure = {
  providerId: string;
  providerName: string;
  code: string;
  message: string;
};

export type ListPage = {
  entries: DriveEntry[];
  nextCursor: string | null;
  providerErrors: ProviderFailure[];
};

export type FilesResponse = ListPage & {
  prefix: string;
  canUpload: boolean;
  uploadUnavailableReason: string | null;
};

export type SearchResponse = {
  query: string;
  entries: DriveEntry[];
  providerErrors: ProviderFailure[];
  truncated: boolean;
  scanned: number;
};

export type FoldersResponse = {
  path: string;
  folders: FolderEntry[];
  providerErrors: ProviderFailure[];
  truncated: boolean;
};

export type StarRecord = {
  id: string;
  kind: 'file' | 'folder';
  path: string;
  name: string;
  providerId?: string;
  providerName?: string;
  size?: number | null;
  starredAt: string;
};

export type TrashRecord = {
  id: string;
  kind: 'file' | 'folder';
  name: string;
  path: string;
  parent: string;
  providerId?: string;
  providerName?: string;
  providerIds?: string[];
  providerNames?: string[];
  size?: number | null;
  deletedAt: string;
};

export type MetaResponse = {
  size: number;
  contentType: string | null;
  etag: string | null;
  lastModified: string;
  storageClass: string | null;
  metadata: Record<string, string>;
};

export type ShareAccess = 'anyone' | 'restricted';
export type ShareRole = 'viewer' | 'editor';
export type ShareKind = 'file' | 'folder';
export type ShareRecipient = { email: string; role: ShareRole };

export type ShareTargetInput =
  | { kind: 'file'; providerId: string; key: string; name: string }
  | { kind: 'folder'; path: string; name: string };

export type ShareView = {
  id: string;
  kind: ShareKind;
  name: string;
  path: string;
  providerId: string | null;
  access: ShareAccess;
  role: ShareRole;
  allowedEmails: string[];
  recipients: ShareRecipient[];
  expiresAt: string | null;
  createdAt: string;
  ownerUid: string;
  ownerName: string;
  ownerEmail: string;
  url: string;
};

export type PublicShareView = Omit<ShareView, 'ownerUid' | 'allowedEmails' | 'recipients'>;

