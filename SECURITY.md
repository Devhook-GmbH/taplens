# Security policy

TapLens handles players' match history on their own devices, so we take security reports seriously
and thank everyone who reports responsibly.

## Reporting a vulnerability

Report vulnerabilities **privately**:

- through GitHub: the repository's **Security** tab → **Report a vulnerability** (private
  vulnerability reporting), or
- by e-mail to the privacy contact published in the privacy policy on the TapLens website.

Never open a public issue, pull request or discussion for a security problem, and do not share
details publicly until a fix is released.

Please include: the affected component and version, steps to reproduce or a proof of concept, the
impact you see, and any suggested fix. Reports in English or Italian are welcome.

## What to expect

- Acknowledgement within 3 business days.
- A first assessment (confirmed, needs more information, or not a vulnerability) within 10 business
  days.
- Fixes ship in a new extension release (and a landing or backend deploy when needed). We credit
  reporters in the advisory unless they prefer otherwise.

There is no paid bug bounty.

## Supported versions

Only the latest extension version published in the browser stores, the current landing page and the
current `main` branch receive security fixes.

## Scope

In scope: the TapLens browser extension, the landing page and its admin dashboard, the Supabase
backend code in this repository (migrations, Row Level Security policies, Edge Functions), and this
repository's CI/CD workflows.

Out of scope: third-party sites the extension is compatible with (including endstep.cc: report their
issues to them), browser or store vulnerabilities, denial-of-service and volumetric tests, social
engineering, and findings from automated scanners without a demonstrated impact.

## Rules for testing

- Test only against your own installation and your own data. Never access, modify or delete other
  people's data, and stop as soon as you reach data that is not yours.
- Do not run automated scanners or load tests against our website, backend or endstep.cc.
- Do not degrade the service for other users.

If you follow these rules in good faith, we will not take legal action against you for your research
and will work with you to understand and fix the issue.

## Privacy-relevant bugs

A bug that sends data off the device beyond what the privacy policy describes (for example
identifiers in telemetry or diagnostics) is a security issue: report it privately as above.
