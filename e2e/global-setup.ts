import { readFileSync } from 'node:fs';
import path from 'node:path';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import {
  CreateBucketCommand,
  DeleteObjectsCommand,
  ListBucketsCommand,
  ListObjectsV2Command,
  S3Client,
} from '@aws-sdk/client-s3';

export const TEST_EMAIL = 'test@example.com';
export const TEST_PASSWORD = 'anydrive-test-password';
export const MINIO_ENDPOINT = 'http://127.0.0.1:9000';
export const TEST_BUCKETS = ['anydrive-e2e', 'anydrive-e2e-2'];

function loadEnv(): void {
  const envPath = path.resolve(process.cwd(), '.env.local');
  let raw = '';
  try {
    raw = readFileSync(envPath, 'utf8');
  } catch {
    return;
  }
  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const index = trimmed.indexOf('=');
    if (index === -1) continue;
    const key = trimmed.slice(0, index).trim();
    let value = trimmed.slice(index + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

async function waitFor(url: string, label: string, attempts = 60): Promise<void> {
  for (let index = 0; index < attempts; index += 1) {
    try {
      const response = await fetch(url);
      if (response.ok || response.status < 500) return;
    } catch {
      // Keep waiting.
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`${label} is not ready at ${url}. Start the Firebase emulators and MinIO first.`);
}

async function seedAuthUser(): Promise<string> {
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY || 'demo-api-key';
  const signUp = await fetch(`http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=${apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD, returnSecureToken: true }),
  });
  const signUpBody = (await signUp.json()) as { localId?: string; error?: { message?: string } };
  if (signUp.ok && signUpBody.localId) return signUpBody.localId;
  if (!signUpBody.error?.message?.includes('EMAIL_EXISTS')) {
    throw new Error(`Could not create the E2E user: ${signUpBody.error?.message ?? signUp.status}`);
  }
  const signIn = await fetch(`http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD, returnSecureToken: true }),
  });
  const signInBody = (await signIn.json()) as { localId?: string; error?: { message?: string } };
  if (!signIn.ok || !signInBody.localId) {
    throw new Error(`Could not sign in the E2E user: ${signInBody.error?.message ?? signIn.status}`);
  }
  return signInBody.localId;
}

async function clearTestUser(uid: string, projectId: string): Promise<void> {
  const app = getApps()[0] ?? initializeApp({ projectId });
  const db = getFirestore(app);
  await db.recursiveDelete(db.doc(`users/${uid}`));
}

async function seedProviderAdmins(projectId: string): Promise<void> {
  const app = getApps()[0] ?? initializeApp({ projectId });
  await getFirestore(app).doc('config/providerAdmins').set({
    emails: [TEST_EMAIL],
    updatedAt: new Date().toISOString(),
  });
}

async function setupBuckets(keepObjects = false): Promise<void> {
  const client = new S3Client({
    region: 'us-east-1',
    endpoint: MINIO_ENDPOINT,
    forcePathStyle: true,
    credentials: { accessKeyId: 'minioadmin', secretAccessKey: 'minioadmin' },
  });
  const existing = await client.send(new ListBucketsCommand({}));
  const names = new Set((existing.Buckets ?? []).map((bucket) => bucket.Name));
  for (const bucket of TEST_BUCKETS) {
    if (!names.has(bucket)) {
      await client.send(new CreateBucketCommand({ Bucket: bucket }));
    }
    if (keepObjects) continue;
    let token: string | undefined;
    do {
      const listed = await client.send(
        new ListObjectsV2Command({ Bucket: bucket, ContinuationToken: token, MaxKeys: 1000 }),
      );
      const keys = (listed.Contents ?? []).flatMap((item) => (item.Key ? [{ Key: item.Key }] : []));
      if (keys.length) await client.send(new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: keys, Quiet: true } }));
      token = listed.NextContinuationToken;
    } while (token);

  }
}

export default async function globalSetup(): Promise<void> {
  loadEnv();
  await Promise.all([
    waitFor('http://127.0.0.1:9099', 'Firebase Auth emulator'),
    waitFor('http://127.0.0.1:8080', 'Firestore emulator'),
    waitFor('http://127.0.0.1:9000/minio/health/live', 'MinIO'),
  ]);
  process.env.FIREBASE_AUTH_EMULATOR_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
  process.env.FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
  const projectId = process.env.FIREBASE_PROJECT_ID || 'demo-anydrive';
  const testUid = await seedAuthUser();
  const adminApp = getApps()[0] ?? initializeApp({ projectId });
  await getAuth(adminApp).updateUser(testUid, { emailVerified: true });
  if (!process.env.E2E_KEEP) await clearTestUser(testUid, projectId);
  await seedProviderAdmins(projectId);
  await setupBuckets(Boolean(process.env.E2E_KEEP));
}
