# AnyDrive

AnyDrive is a unified drive over multiple S3-compatible storage providers. Sign in with Firebase Auth, connect AWS S3, Cloudflare R2, MinIO, Wasabi, or a custom endpoint, and browse every enabled bucket as one Google Drive-style tree.

- Next.js 15 App Router, React 19, TypeScript strict, Tailwind CSS v4
- Firebase Auth with HttpOnly session cookies and Firebase Admin verification
- Firestore metadata through Admin SDK only; browser access is denied by rules
- AES-256-GCM encrypted provider secrets
- Direct browser-to-S3 uploads with presigned single PUT and multipart URLs
- Unified folders, provider badges, search, stars, trash, rename/move
- Previews for images, PDF, DOCX, text, audio, and video, including public share pages
- Public share links with email whitelists, folder browsing and editor uploads, expiry, and revoke
- R2 free-tier tracking per account with automatic upload failover

## Architecture

```mermaid
flowchart LR
  B[Browser] -->|session cookie| N[Next.js API]
  B -->|presigned PUT / multipart| S3[(S3-compatible buckets)]
  N -->|Admin SDK| F[(Firestore)]
  N -->|AWS SDK v3| S3
  N -->|302 presigned GET| B
  B -->|authenticated Range proxy| N
```

- Provider credentials are encrypted on the server and never returned to the browser.
- Folder listings from all enabled providers are merged by logical path; duplicate files in different providers stay distinct.
- Uploads go directly from the browser to the selected bucket. The server signs URLs and records each upload. Bucket CORS must allow the app origin, `PUT`, and expose `ETag`.
- Downloads use short-lived presigned URLs. Previews stream through an authenticated, Range-capable proxy, so bucket CORS is not required for reads.
- Raster images under 25 MB are converted to WebP at 480 px for thumbnails and 1920 px for full previews when the result is smaller. Downloads always return the original object. Transformed previews use private browser caching for 10 minutes.
- Trash is a Firestore overlay. Trashing hides files without moving or copying objects; purge performs the real S3 deletes.

## Requirements

- Node.js 22+
- pnpm 10+
- A Firebase project with Authentication and Firestore
- Java 21+ only if you use local Firebase emulators
- An S3-compatible provider (or MinIO/LocalStack for development)
- Chromium only if you run Playwright E2E tests

## Firebase setup

This repository targets the Firebase project **`my-is3`** (see `.firebaserc`). The registered web app is **AnyDrive**. Email/password and Google sign-in are configured in `firebase.json`.

1. Enable the required APIs and create Firestore in the app's region. This deployment uses Standard edition in `asia-southeast2` (Jakarta).
2. Configure Authentication providers and deploy them:

```bash
npx -y firebase-tools@latest use my-is3
npx -y firebase-tools@latest deploy --only auth
```

3. Deploy the closed Firestore rules and composite indexes:

```bash
npx -y firebase-tools@latest deploy --only firestore:rules,firestore:indexes
```

`firestore.rules` denies all direct client reads and writes. The app uses the Admin SDK from server routes, which bypasses these rules. The `providers` composite index is required for `enabled == true` ordered by `priority`. A new index must finish building before the first listing request succeeds.

4. Authentication → Settings → Authorized domains must include `localhost` and the production hostname. For this deployment: `drive.hanifu.id`.

5. Project settings → Service accounts: generate an Admin SDK private key. Store it only in Vercel environment variables or an ignored local file; never commit it.

## Environment

```bash
cp .env.example .env.local
```

| Variable | Required | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_FIREBASE_API_KEY` | yes | Firebase web app |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | yes | Firebase web app |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | yes | Firebase web app |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | yes | Firebase web app |
| `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | no | Firebase web app metadata |
| `FIREBASE_PROJECT_ID` | yes | Admin SDK project |
| `FIREBASE_CLIENT_EMAIL` | yes | Admin SDK service account |
| `FIREBASE_PRIVATE_KEY` | yes | Admin SDK key; literal `\n` is accepted |
| `CREDENTIAL_ENCRYPTION_KEY` | yes | AES key material; generate with `openssl rand -base64 32` |
| `ANYDRIVE_ADMIN_EMAILS` | no | Fallback comma-separated provider admins when the Firestore config document is missing or unreadable. Firestore is the source of truth |
| `NEXT_PUBLIC_APP_URL` | yes | Public origin, used for CSRF checks, CORS docs, and share links |
| `R2_WARNING_PERCENT` | no | Warning threshold, default `70` |
| `R2_PAUSE_PERCENT` | no | Upload pause threshold, default `80`, clamped at/above warning |
| `ALLOW_PRIVATE_S3_ENDPOINTS` | no | Permit private/loopback endpoints for trusted self-hosting |
| `ALLOW_INSECURE_S3_ENDPOINTS` | no | Permit HTTP endpoints for trusted self-hosting |
| `FIREBASE_AUTH_EMULATOR_HOST` | no | Admin Auth emulator, e.g. `127.0.0.1:9099` |
| `FIRESTORE_EMULATOR_HOST` | no | Admin Firestore emulator, e.g. `127.0.0.1:8080` |
| `NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST` | no | Browser Auth emulator |

Never expose Admin credentials or `CREDENTIAL_ENCRYPTION_KEY` to the browser. Rotating or deleting the encryption key makes existing provider secrets unrecoverable; remove and re-add providers if that happens.

### Who can manage storage providers

Provider management is stored in Firestore and checked on the server after Firebase session verification, then again in every provider mutation route.

Create or edit this document in the Firebase Console under **Firestore Database**:

```text
config/providerAdmins
{
  "emails": [
    "sekuritaskan.hanif@gmail.com",
    "hanifdwyputrasembiring@gmail.com"
  ],
  "updatedAt": <timestamp>
}
```

- Only verified Firebase accounts whose email appears in `emails` can add, edit, delete, test, measure, or reorder providers. Admin-check reads use the Admin SDK; Firestore rules still deny all browser access.
- The list is read through a 30-second server cache. Changes take effect within 30 seconds without a redeploy.
- If the document is missing or unreadable, `ANYDRIVE_ADMIN_EMAILS` is used as a bootstrap/emergency fallback. If neither source contains an email, provider management is denied. The app never falls back to “everyone is an admin”.
- Non-admin users still sign in and can open files shared with them, but `/settings` redirects to `/drive`, provider-management APIs return `403 PROVIDER_ADMIN_REQUIRED`, and the drive UI hides bucket configuration actions.
- Provider data remains per user. The admin list controls who may configure buckets; it does not merge one admin’s buckets into another admin’s drive.
- For local development, the E2E global setup seeds `config/providerAdmins` with `test@example.com`. For manual local development, create the same document in the Firestore emulator UI or use the Admin SDK.

## Deploy to Vercel

The production deployment is linked to Vercel project **`anydrive`** on the Hobby plan:

- Production: https://drive.hanifu.id
- Vercel alias: https://anydrive-five.vercel.app
- Vercel inspection: https://vercel.com/sekuritaskanhanif-gmailcoms-projects/anydrive
- Node.js 22, functions in `sin1`, Firestore in Jakarta
- Firebase project `my-is3`, with Auth, Firestore, and Admin SDK

Vercel runs the Next.js server and API routes. Firebase provides authentication, session verification, and Firestore. Bucket uploads still go directly from the browser to S3; Vercel never proxies upload bodies.

### Production environment variables

Set these in Vercel under **Settings → Environment Variables** for Production. The Firebase web values are public; the Admin private key and encryption key are secrets.

| Variable | Value |
| --- | --- |
| `NEXT_PUBLIC_FIREBASE_API_KEY` | Firebase web app config |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | `my-is3.firebaseapp.com` |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | `my-is3` |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | Firebase web app ID |
| `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | Firebase sender ID |
| `NEXT_PUBLIC_APP_URL` | `https://drive.hanifu.id` |
| `FIREBASE_PROJECT_ID` | `my-is3` |
| `FIREBASE_CLIENT_EMAIL` | Admin SDK service account email |
| `FIREBASE_PRIVATE_KEY` | Admin SDK private key; literal `\n` is accepted |
| `CREDENTIAL_ENCRYPTION_KEY` | 32 random bytes, base64 encoded |
| `ANYDRIVE_ADMIN_EMAILS` | Optional fallback; Firestore `config/providerAdmins` is authoritative |
| `R2_WARNING_PERCENT` | `70` |
| `R2_PAUSE_PERCENT` | `80` |
| `ALLOW_PRIVATE_S3_ENDPOINTS` | `false` |
| `ALLOW_INSECURE_S3_ENDPOINTS` | `false` |

Do not set any `*_EMULATOR_HOST` variable in production. Keep `CREDENTIAL_ENCRYPTION_KEY` backed up: changing it makes existing provider credentials unreadable. The Admin private key and encryption key are excluded from the Vercel upload by `.vercelignore`; they must exist only as encrypted Vercel environment variables.

### Deploy

```bash
npx -y vercel@latest link --yes
npx -y vercel@latest env ls
npx -y vercel@latest --prod
```

If the production hostname changes, update both `NEXT_PUBLIC_APP_URL` in Vercel and the Firebase Auth authorized-domain list. Preview deployments use different hostnames, so Google sign-in will reject them unless each hostname is added, or unless you use a stable custom domain.

The GitHub repository is not connected to this Vercel project yet. Connect it in **Project → Settings → Git** to enable push-to-deploy; CLI deployments work without it. `.vercelignore` excludes `.agents`, test artifacts, and all local env/secret files.

### Firebase index requirement

The first production listing needs the `providers` composite index from `firestore.indexes.json`. Deploy and wait for it to finish:

```bash
npx -y firebase-tools@latest deploy --only firestore:indexes
npx -y firebase-tools@latest firestore:indexes
```

## Run

```bash
pnpm install
pnpm dev
```

Open `http://localhost:3000`, sign in, then open **Settings → Providers** and add a bucket.

### Add a provider

- **Cloudflare R2**: endpoint `https://<account_id>.r2.cloudflarestorage.com`, region `auto`, path-style off. Create an R2 API token with Object Read & Write.
- **AWS S3**: leave endpoint blank, choose the bucket region, path-style off.
- **MinIO**: endpoint such as `http://127.0.0.1:9000`, region `us-east-1`, path-style on.
- **Wasabi**: endpoint such as `https://s3.us-east-1.wasabisys.com`, region matching the endpoint, path-style off.
- **Custom**: any S3-compatible endpoint; path-style is on by default.

Enabled providers appear in the unified tree. Priority controls upload routing when R2 is paused. Disabling a provider hides it from the drive but does not touch the bucket.

## Bucket CORS

Direct uploads need CORS on every bucket. Allow your app origin, `PUT`/`GET`/`HEAD`, allow `Content-Type` (or `*`), and **expose `ETag`** so multipart uploads can complete.

```json
[
  {
    "AllowedOrigins": ["http://localhost:3000", "https://your-app.example.com"],
    "AllowedMethods": ["PUT", "GET", "HEAD"],
    "AllowedHeaders": ["Content-Type"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

For R2, apply this in the bucket's CORS settings. For AWS S3:

```bash
aws s3api put-bucket-cors --bucket YOUR_BUCKET --cors-configuration file://cors.json
```

For MinIO, the server's `MINIO_API_CORS_ALLOW_ORIGIN` setting can serve local browser uploads, including multipart in recent builds. Verify the `OPTIONS` preflight and confirm the browser can read `ETag`; bucket CORS APIs vary by MinIO build. If the build supports bucket-level CORS, apply the JSON above.

Without `ExposeHeaders: ["ETag"]`, multipart uploads fail with an actionable CORS message. Single PUT uploads and reads still work.

## IAM policy

The key needs object read/write and list access under the configured prefix:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "s3:ListBucket",
        "s3:GetObject",
        "s3:PutObject",
        "s3:DeleteObject",
        "s3:AbortMultipartUpload",
        "s3:ListMultipartUploads",
        "s3:ListParts",
        "s3:UploadPartCopy"
      ],
      "Resource": ["arn:aws:s3:::YOUR_BUCKET", "arn:aws:s3:::YOUR_BUCKET/*"]
    }
  ]
}
```

Tagging permissions are not required: AnyDrive never copies S3 tags. Rename/move copies object metadata, including content type and custom metadata. Conditional copy is used only for native AWS S3; R2, MinIO, Wasabi, and custom endpoints skip `CopySourceIfMatch`.

For large multipart moves, no additional actions are needed beyond the policy above; `UploadPartCopy` combines `GetObject` on the source with `PutObject` on the destination.

## Cloudflare R2 limits and routing

AnyDrive tracks these free-tier limits:

| Metric | Free tier |
| --- | --- |
| Storage | 10 GB-month (decimal 10,000,000,000 bytes) |
| Class A operations | 1,000,000 / month |
| Class B operations | 10,000,000 / month |
| Egress | Free |

Behavior:

- 70% (configurable): warning banner.
- 80% (configurable): R2 is skipped for **new uploads**. Existing files remain downloadable and previewable. Uploads route to the next eligible provider by priority.
- 100%: exceeded state and a hard upload block if no other provider is eligible.
- Any R2 provider on the same endpoint host shares one account usage record. Storage is summed across those providers.
- R2 storage must be measured before uploads are allowed (`R2_STORAGE_UNMEASURED`). Provider creation starts a resumable measurement; **Measure storage** on the provider or usage page resumes it. An interrupted scan continues from its cursor.
- Upload reservations are atomic and include in-flight size and estimated Class A operations, so concurrent uploads cannot overshoot the pause threshold.
- Counts cover operations made through AnyDrive only. Presigned download and share GETs are invisible, so Class B is a lower bound. External tools and Cloudflare dashboard traffic are also invisible. Measure storage after external changes.

## Uploads, folders, and trash

- Files up to 8 MiB use one presigned PUT. Larger files use multipart with 8 MiB+ parts, a 3-part browser pool, progress, retry for failed parts, and `ETag` collection.
- Duplicate names are resolved by claiming a Firestore upload-name lock and checking `HeadObject`, producing names like `report (1).pdf`.
- Folder rename/move copies every object then deletes the source. It is limited to 1,000 objects and returns `FOLDER_TOO_LARGE` above that. Copy failure rolls back targets created by that provider; source objects are not deleted until the copy completes. A timed-out copy can leave a visible partial target that can be trashed and retried.
- Trash hides objects via Firestore records. Restore is instant. Empty trash performs real deletes in batches; folder purge is limited to 10,000 objects per request and can be retried.
- Provider endpoint/bucket/prefix changes are blocked while trash or pending uploads depend on the old identity.
- Cross-provider file moves are not offered. Folder moves still apply to every provider containing that folder.

## Sharing

- Files and folders can be shared through a public link. Folder links browse the merged folder tree and include nested files.
- **Restricted** links require Firebase sign-in with an invited email and at least one recipient email. **Anyone with the link** links work without sign-in and are bearer secrets.
- Folder links are view-only by default. For restricted folder links, each invited email can be **Viewer** or **Editor** independently. Editors can upload new files but cannot delete, rename, or move existing content.
- Links support 1-hour, 24-hour, 7-day, 30-day, and no-expiry settings. Revoke immediately deletes the token index and email access records.
- Renaming or moving an owner file/folder updates its existing share target, so issued links keep working. Trashed or deleted files return a closed-link error.
- Set `NEXT_PUBLIC_APP_URL` to the deployed origin; generated share URLs and CSRF checks use it.

## Folder and provider limits

- 20 providers per user.
- Logical paths up to 20 segments and S3 keys up to 1,024 UTF-8 bytes.
- Search scans up to five 1,000-key pages per provider and returns at most 200 matches.
- Folder transfer cap: 1,000 objects.
- Trash purge cap: 10,000 objects per request; repeat Empty trash for larger folders.

## Local development and verification

### Firebase emulators

```bash
pnpm emulators
```

Auth runs on `9099`, Firestore on `8080`, and the emulator UI on `4000`. Use a `.env.local` with emulator hosts, project `demo-anydrive`, and a local encryption key:

```env
FIREBASE_PROJECT_ID=demo-anydrive
NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-anydrive
NEXT_PUBLIC_FIREBASE_API_KEY=demo-api-key
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=demo-anydrive.firebaseapp.com
NEXT_PUBLIC_FIREBASE_APP_ID=1:1234567890:web:anydrive
CREDENTIAL_ENCRYPTION_KEY=local-development-only-key
NEXT_PUBLIC_APP_URL=http://localhost:3000
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080
NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
ALLOW_PRIVATE_S3_ENDPOINTS=true
ALLOW_INSECURE_S3_ENDPOINTS=true
```

No Firebase bypass exists. The app always verifies a real Firebase ID token and session cookie.

### S3 for local tests

Use a MinIO container if Docker is available:

```bash
docker run -d --name anydrive-minio -p 9000:9000 -p 9001:9001 \
  -e MINIO_ROOT_USER=minioadmin -e MINIO_ROOT_PASSWORD=minioadmin \
  -v /tmp/anydrive-minio/data:/data minio/minio server /data --console-address :9001
```

MinIO's public binary downloads are no longer maintained. If you build MinIO from the archived source, run:

```bash
cd /path/to/minio
go build -o /tmp/anydrive-minio/minio .
MINIO_ROOT_USER=minioadmin MINIO_ROOT_PASSWORD=minioadmin \
MINIO_API_CORS_ALLOW_ORIGIN=http://localhost:3000 \
/tmp/anydrive-minio/minio server /tmp/anydrive-minio/data --address :9000 --console-address :9001
```

Create buckets `anydrive` and `anydrive2`, then verify CORS with an `OPTIONS` preflight from `http://localhost:3000` and confirm `ETag` is readable in the response. If your MinIO build supports bucket CORS, apply the CORS JSON above. MinIO needs region `us-east-1` even if the provider type is R2 for usage testing. Add a provider with endpoint `http://127.0.0.1:9000`, path-style on, and `ALLOW_PRIVATE_S3_ENDPOINTS=true` / `ALLOW_INSECURE_S3_ENDPOINTS=true` for production-mode runs.

### Checks

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

Playwright is configured for Chromium and expects the emulators, MinIO, and buckets to be running:

```bash
pnpm exec playwright install chromium
pnpm test:e2e
```

The E2E helper creates the owner test user, clears only that user's Firestore subtree, and empties its dedicated `anydrive-e2e` buckets. Other emulator users and buckets are left untouched. The sharing spec also seeds an invited user, then exercises folder invites, guest upload, public file preview, shared-with-me, and revoke. Full browser upload/preview tests require the app and S3 CORS to be configured as above.

## Security notes

- Session cookies are HttpOnly, SameSite=Lax, and verified with revocation checks on every API request and protected page.
- Mutating APIs require a same-origin `Origin` header.
- Firestore client access is denied; all metadata is read and written with the Admin SDK.
- Provider secrets are encrypted with AES-256-GCM and an AAD bound to the user and provider ID.
- Provider endpoints are checked against private/link-local/loopback/metadata hosts. Production also resolves DNS and rejects private addresses. `ALLOW_PRIVATE_S3_ENDPOINTS` and `ALLOW_INSECURE_S3_ENDPOINTS` are explicit self-hosting escapes; use them only with an egress firewall you control. DNS rebinding cannot be fully prevented in-process.
- Preview/proxy responses ignore the object's stored MIME type. Only safe raster images, PDF, video/audio, and plain text are served with safe types. HTML/SVG are forced to text; unknown types download as `application/octet-stream`. Responses set `X-Content-Type-Options: nosniff` and `Content-Security-Policy: default-src 'none'; sandbox`.
- DOCX previews fetch the attachment, convert it to HTML in the browser with Mammoth, then sanitize the result with DOMPurify before rendering. The 20 MB cap keeps conversion local. Embedded macros and objects are not executed; external document links remain ordinary links.
- Share links use 256-bit random tokens. Only token hashes are indexed; owner share records keep the token so links can be copied. Restricted links require Firebase sign-in with an invited email; anyone links are bearer secrets. Links can expire after 1 hour, 24 hours, 7 days, or 30 days, or have no expiry. Revoking deletes the link index and access records immediately.
- Rotating `CREDENTIAL_ENCRYPTION_KEY` invalidates stored provider secrets.

## Troubleshooting

- **Upload fails with HTTP 403/CORS**: check the bucket CORS origin, `AllowedMethods`, and `ExposeHeaders: ["ETag"]`. Single PUT does not need ETag; multipart completion does.
- **Session immediately expires**: verify the Admin service account belongs to the same project as the web app, and that the private key newlines are correct.
- **Provider test fails on localhost**: set `ALLOW_PRIVATE_S3_ENDPOINTS=true` and `ALLOW_INSECURE_S3_ENDPOINTS=true` only for local development.
- **R2 uploads blocked after adding a bucket**: storage is unmeasured. Open Providers or Usage and click **Measure storage**.
- **Rename/move returns `FOLDER_TOO_LARGE`**: move subfolders separately; the cap prevents request timeouts.
- **Trash restore did not reveal an item**: its parent folder may still be in Trash. Restore the parent first.
- **Preview says unavailable**: the type is not in the safe preview allowlist, or the file exceeds the image/text preview limit. Download it instead.

## License and attribution

AnyDrive is an original implementation. It was informed by Google Drive's interaction model and by reading the AGPL-3.0 Opndrive project for behavior only; no Opndrive source, CSS, or assets are included.
