# TapLens — Claude Code guide

@AGENTS.md

## Claude Code specifics

- `AGENTS.md` (imported above) is the single source of instructions for every agent; edit it there,
  not here. This file only adds what is specific to Claude Code.
- **`@alscec` is the sole maintainer:** the only person who approves pull requests, merges into
  `main` and approves store or infrastructure releases. Never approve, merge or publish on anyone's
  behalf, and never push to `main` (blocked by the ruleset; your local permissions deny it too).
- The rules in `.claude/rules/` load automatically when you work on matching paths; the skills in
  `.claude/skills/` (`trunk-flow`, `verify-change`, `add-config-variable`, `endstep-contract`,
  `release`) are invoked by name. Use `trunk-flow` for every change.
- `.claude/settings.json` denies reading `.env` files and infrastructure state, force pushes, pushes
  to `main` and `--no-verify`. Do not work around a denied action with another tool or a script:
  stop and tell your user.
