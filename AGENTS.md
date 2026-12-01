# AGENTS.md

<!-- ai-contract:begin profiles=base,node schema=1 -->
This repo follows the agent-rules contract. Do not read the whole contract. Load only the section you need
from D:/agent-rules/contract/stack-contract.md: "Data Egress Firewall", "UI Design Contract", "Desktop shell policy",
"Accessibility floor", "Benchmark composition". Follow its "Completion Upgrade Proposals" rules when finishing a task.
Code work follows D:/agent-rules/workflow/code-workflow.md (tiers, the cycle, auto-merge). Issues, merge requests,
commits, changelog, README and what never gets committed: D:/agent-rules/workflow/writing-standards.md.

## First action of every session
Run `python "D:/agent-rules/tools/ai_contract.py" doctor --harness <claude|codex|dsh|grok> --project .`
and read the result. Any FAIL line: say so, fix it or ask. Never continue as if it passed. A harness
that cannot load a required item must name it at the start, not skip it silently.

## Rules that hold in every harness
- A task is done only with the real output of the repo gates below, not a description of it.
- Smallest correct change. Read the surrounding code first and reuse its patterns.
- Report what was skipped or not verified.
- Keep `CHANGELOG.md` (Keep a Changelog format, newest first). Every change a user would notice adds an entry under `[Unreleased]` in the same merge request as the change.
- Issues, merge requests, commits and the changelog are written in English, in full sentences, from the templates in `.gitlab/`.

## Project setup (first session)
Add `## Gates` (the local gate command and CI), `## Tracker` (the GitLab project, its area labels and epics) and
`## Workflow overrides` to this file, then create the folders listed in code-workflow.md section 0.

## Triggers (load only when asked)
- `/QLoop`, "improve until it scores": D:/agent-rules/protocols/qloop-protocol.md (UI: D:/agent-rules/protocols/qloop-ui-protocol.md).
- Mission closure, RETEX, sponsor report, handoff: D:/agent-rules/protocols/mission-closure-retex-protocol.md.

## Gates
Fast gates run from `.githooks/pre-commit` (`git config core.hooksPath .githooks`): `npm run precommit`.
Define the full gate list in this file before the first feature.
<!-- ai-contract:end -->

## Project rules

This repo is the **public career hub & CV factory** of Johan Proust (`bobcat88.github.io`, Project Phoenix).

### Applications Privacy Rule (MANDATORY)
- Tailored job applications **NEVER** live in this public repo (GitHub Pages is world-readable). They live in the **private** companion repo `career-applications`, accessed here only through the gitignored symlink `application`.
- **Public** (this repo): `factory/`, `library/`, master templates, generic `cv/` exports, `index.html`. Zero company-specific overrides, zero offer files, zero referent PII.
- **Referents:** `factory/render.js` reads `## Référents` only from private `offer.md` files inside `career-applications`. Never store referent names or contacts in `library/` or tracked docs.
- `.gitignore` must keep a **bare** `application` line (`application/` fails to ignore a symlink and leaks private data).
- On Windows, verify `Get-Item application | Select-Object LinkType,Attributes` shows `SymbolicLink` / `ReparsePoint` (never plain `Directory`; never use Git-Bash `ln -s`).

### Phoenix Positioning & Content Rules
- Problems **before** tools · results **before** missions · value **before** responsibilities.
- `library/experience.json`, `library/profile.json`, `library/skills.json`, `library/case-studies.json`, and `library/missions.json` are the SSOT; run `bun run build:all` after library edits.

## Gates
- `bun test factory/tests/render.test.mjs`
- `git check-ignore application` (must output `application`)
- `.githooks/pre-commit` blocks committing any `application` path, whitespace errors, or failing `bun test` checks.
- `python "D:/agent-rules/tools/ai_contract.py" doctor --harness claude --profile node --project .`

## Tracker
- Private GitLab issue tracker: `https://gitlab.com/johanproust/bobcat88.github.io`
- Area labels: `area:ats`, `area:layout`, `area:factory`, `area:content`, `area:site`, `area:privacy`, `area:hygiene`.

## Workflow overrides
- `origin` is private GitLab (`https://gitlab.com/johanproust/bobcat88.github.io.git`) where all code, issues, MRs, and work branches live.
- `github` is the public GitHub Pages deploy remote (`https://github.com/bobcat88/bobcat88.github.io`). Never push to `github` without passing all privacy checks and explicit human approval.
- Project runtime is Bun (`bun test`) rather than npm.
