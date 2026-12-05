# BlacqVibes media API

This Node.js service accepts authenticated media uploads, validates them before
Storage, and keeps service-role access on the server. It is not the admin UI and
must not be bundled into the Vite frontend.

## Local checks

Requirements: Node.js 22 or later. From this directory:

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run dev
```

Copy `.env.example` to `.env` only for local work, then replace the placeholder
values with keys from a local Supabase instance. Keep `.env` out of source control.
Do not use a production service-role key for local testing.
For deployments, inject environment variables through the hosting platform and
use `npm.cmd start`; do not commit a populated `.env` file.

The upload endpoint is `POST /v1/media/uploads`. Send the current user's Supabase
access token as `Authorization: Bearer <token>`, a unique
`Idempotency-Key`, `X-Media-Kind: image|audio`, and the raw file body with
`Content-Type: application/octet-stream`. The publish endpoint is
`POST /v1/media/:assetId/publish` and separately requires `media.publish`.

The public contact form submits JSON to `POST /v1/contact-messages` with an
`Idempotency-Key`. The service validates the payload, hashes the source IP and
normalized sender email with the server-only service credential, consumes the
database's atomic contact limiter, then inserts through the trusted server
client. Defaults are five submissions per identifier per hour and may be
configured with `CONTACT_RATE_LIMIT_MAX` and
`CONTACT_RATE_LIMIT_WINDOW_SECONDS`. Admin inbox reads use
`GET /v1/contact-messages`; status changes use
`PATCH /v1/contact-messages/:messageId`. Those routes require the caller's
Supabase bearer token and execute inbox queries with that user token so the
existing RLS policies and status triggers remain in force.

The unit tests use Node's built-in test runner and temporary files. They cover
contact validation, duplicate submission keys, rate limiting and admin permissions,
plus authorization, declared media-kind versus detected file signature, size boundary
handling, interrupted streams, cleanup, configuration, and in-memory rate limits.
They do not apply migrations or verify Supabase RLS, Storage, TUS, RPCs, or
cross-service recovery.

## Local Supabase integration checks

After applying the project migrations to a disposable local Supabase instance
(never a live project), create an active test admin and grant only the needed
permissions. Then verify:

1. An unauthenticated request and an admin without `media.create` are rejected
   before a Storage object is created.
2. A valid JPEG/PNG/WebP/AVIF image up to 10 MiB and valid MP3/M4A/AAC/OGG/WAV
   audio up to 200 MiB are accepted; the next byte over each limit is rejected.
3. Mislabeled or malformed files are rejected, and temporary files and incomplete
   TUS uploads are cleaned up.
4. A normal admin with `media.create` but not `media.publish` can upload a private
   draft but cannot publish it. Public buckets remain unreadable for drafts.
5. A permitted publisher can retry a partially completed publish without creating
   duplicate objects or metadata; source drafts are removed after publication.
6. Interrupt requests during receiving, Storage upload, and RPC completion; inspect
   the operation ledger and confirm retries or cleanup leave no public orphan.
7. Verify CORS against the configured site origin and check rate limits from
   multiple users and concurrent requests.

The service's request limiter is per process; production deployments with
multiple instances need a shared rate-limit backend. Stale operation records and
temporary upload directories are reconciled after six hours; incomplete public
promotion operations are reconciled after 15 minutes. Audio validation parses
container/metadata but does not fully decode every audio frame.

## AzuraCast analytics

Set `AZURACAST_BASE_URL`, `AZURACAST_STATION_ID`, and `AZURACAST_API_KEY`
together in the Media API server environment. The key must be a read-only
AzuraCast API key; do not add it to Vite variables. The service sends it as a
Bearer token when requesting `/api/nowplaying/{station_id}` and never returns
the credential to clients. The Admin Analytics live route requires
`analytics.read` (or Master Admin access) and the browser refreshes it every 30
seconds. The server samples current listeners once per minute.

Historical listener values are retained for 90 days. Peak means the largest
observed concurrent count in a sample, not a guaranteed unsampled peak.
Listening hours are an estimate computed by trapezoid integration between
adjacent listener samples; intervals over three minutes contribute zero. The
trend's average is average concurrent listeners from sampled intervals. It is
not a count of unique people or sessions. AzuraCast report endpoints vary by
installation version, so the integration does not parse unverified report
shapes. No radio history appears before snapshots are collected.
