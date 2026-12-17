---

name: release
description: Use when asked how to release/publish the extension, deploy the landing page, or send the update e-mail — explains the automated pipeline and what (not) to do manually.
---

# Releases are automated — don't publish by hand

- **Landing page:** every green CI on `main` deploys `apps/web` to Cloudflare Pages
  (`cd-web.yml`), followed by a smoke test (status codes + HSTS). Only the tip of `main` ships: a
  commit whose CI ends after a newer one's is skipped (ADR-0043). To re-ship by hand, run the
  workflow (`workflow_dispatch`) on `main`.
- **Extension:** release-please (`release.yml`) keeps a release PR updated from Conventional Commits.
  Merging it tags `extension-vX.Y.Z`, then the workflow:
  1. builds and zips the extension (`pnpm --filter @taplens/extension zip`), attaches zip + SHA256SUMS
     to the GitHub Release;
  2. uploads and submits it to the Chrome Web Store (API v2, OAuth2 refresh token → short-lived access token, ADR-0011);
  3. sends the changelog as a Resend broadcast (idempotent per tag; `RELEASE_EMAIL_DRY_RUN=true`
     variable for rehearsal).
- To change what goes in the changelog, change the commit messages/types — not the CHANGELOG file.
- Never edit `version` in `apps/extension/package.json` or `.release-please-manifest.json` by hand.
