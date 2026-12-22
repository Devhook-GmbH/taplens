# Privacy, GDPR & legal

- **Local-first:** match history, decks and stats live in IndexedDB on the user's device. Only the
  optional cloud sync (explicit, authenticated, free account) sends user data to Supabase (EU region, RLS on every table).
- **Anonymous telemetry contract** = `packages/shared/src/schemas/telemetry.ts` (`z.strictObject`):
  cards, archetypes, game number, play/draw, result, ISO week. Never add user ids, usernames,
  opponent names, IPs, precise timestamps, device or session identifiers. Any change to this
  schema or to `supabase/migrations` touching telemetry needs a privacy review noted in the PR, and
  an update of the privacy policy (`legal.privacy` in all five `apps/web/src/i18n/*.ts` dictionaries).
- Telemetry is **opt-in** (consent, EDPB Guidelines 2/2023, ADR-0014): off until the user flips the
  switch (`telemetry.optIn.v1`, fallback `false`; the legacy `telemetry.optOut.v1` is never read).
  Consent is checked before any network call and fails closed. Rows in `sideboard_events` are
  purged 12 months after their ISO week (pg_cron `purge-expired-sideboard-events`).
- **Device-only fields (ADR-0063):** `Match.endstepMatchId`, `endstepHistoryId`, `opponentKey` (HMAC of
  the opponent's username with a device key kept only in the background) and `rating` (the player's
  own). Never synced, never in telemetry, diagnostics or bug reports; `opponentKey` never in backups.
  Plaintext usernames are hashed on arrival in the background and never stored (no drafts, no logs).
- **Bug reports:** only the allow-listed `DiagnosticSnapshotSchema`; free text passes through
  `redactText`; the user sees the snapshot before sending.
- **Logs:** never log request bodies, headers, IPs, tokens or env values (client or server).
- **Landing:** no cookies, no analytics, no third-party requests. Adding any would require a consent
  banner and a cookie-policy update — discuss first. The only client storage is the explicit language
  choice (`localStorage` `taplens.locale.v1`, strictly necessary, documented in the cookie policy).
- **Firefox:** telemetry is declared as optional `technicalAndInteraction` data collection and is sent
  only if the user granted it in Firefox *and* opted in (fail closed); the popup requests the
  permission inside the opt-in click.
- **Admin dashboard (`/admin`, ADR-0007):** the only page allowed to connect beyond 'self', and only to
  our Supabase project (CSP generated at build). It receives aggregates and sanitized bug reports —
  never e-mails, synced-match payloads or raw telemetry rows. Access = `ADMIN_EMAILS` allow-list AND
  `app_metadata.role = 'admin'` (RLS); keep both layers.
- **Trademarks:** the product is "TapLens". "Endstep" may appear only in compatibility statements
  ("compatible with endstep.cc"), never in the name, logo, store title or domain. Always include the
  non-affiliation disclaimer for Endstep and Wizards of the Coast where the product is described.
- Legal texts are drafts until reviewed by counsel (`docs/legal-review.md`).
