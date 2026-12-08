# Privacy, GDPR & legal

- **Local-first:** match history, decks and stats live in IndexedDB on the user's device. Only Pro
  cloud sync (explicit, authenticated) sends user data to Supabase (EU region, RLS on every table).
- **Anonymous telemetry contract** = `packages/shared/src/schemas/telemetry.ts` (`z.strictObject`):
  cards, archetypes, game number, play/draw, result, ISO week. Never add user ids, usernames,
  opponent names, IPs, precise timestamps, device or session identifiers. Any change to this
  schema or to `supabase/migrations` touching telemetry needs a privacy review noted in the PR, and
  an update of the privacy policy (`apps/web/src/pages/privacy.astro`).
- Telemetry is **opt-out** with a one-click switch (`telemetry.optOut.v1`) and must be honoured
  before any network call.
- **Bug reports:** only the allow-listed `DiagnosticSnapshotSchema`; free text passes through
  `redactText`; the user sees the snapshot before sending.
- **Logs:** never log request bodies, headers, IPs, tokens or env values (client or server).
- **Landing:** no cookies, no analytics, no third-party requests. Adding any would require a consent
  banner and a cookie-policy update — discuss first.
- **Admin dashboard (`/admin`, ADR-0007):** the only page allowed to connect beyond 'self', and only to
  our Supabase project (CSP generated at build). It receives aggregates and sanitized bug reports —
  never e-mails, synced-match payloads or raw telemetry rows. Access = `ADMIN_EMAILS` allow-list AND
  `app_metadata.role = 'admin'` (RLS); keep both layers.
- **Trademarks:** the product is "TapLens". "Endstep" may appear only in compatibility statements
  ("compatible with endstep.cc"), never in the name, logo, store title or domain. Always include the
  non-affiliation disclaimer for Endstep and Wizards of the Coast where the product is described.
- Legal texts are drafts until reviewed by counsel (`docs/legal-review.md`).
