<!-- codebase-memory-mcp:start -->
## Codebase Memory MCP — mandatory code graph

`codebase-memory-mcp` replaces GitNexus for code graph, repository intelligence, architecture, call-path, and impact-analysis work.

Before relying on it, every Claude Code, Codex/GPT, Gemini/Antigravity, or other agent must explicitly verify its own MCP connection to `codebase-memory-mcp`. Never assume installer auto-detection, another agent's configuration, or a previous machine/session is sufficient. If the MCP is missing, configure the current agent at user scope with the installed binary, restart/reload the agent if required, and verify the connection before using graph claims.

- Prefer the codebase-memory graph tools over broad grep/file-by-file discovery for structural questions.
- Check project index status and coverage before treating graph results as exhaustive.
- Run graph impact analysis before editing a function, class, or method; warn before HIGH or CRITICAL changes.
- Run `detect_changes` before commit/push and review affected symbols and flows.
- If this session does not expose the MCP tools, say so explicitly and use targeted source inspection as fallback; never silently use GitNexus.
- Visualizer: `http://localhost:9749` (`Codebase Memory Visualizer.url` on the Desktop).

<!-- codebase-memory-mcp:end -->

# Applications privacy rule (MANDATORY)

Tailored job applications **NEVER** live in this public repo (served via GitHub Pages = world-readable). They go in the **PRIVATE** repo `career-applications` (`github.com/bobcat88/career-applications`), surfaced here via a **gitignored symlink** `application/`.

- **Public** (this repo): factory, `library/`, master CV designs — generic, shareable.
- **Private** (`career-applications`): per-company `offer.md`, tailored CVs, lettres, pitches, gap analyses, source captures — anything naming a target company or tied to a specific offer.

**Référents.** `factory/render.js` (`parseReferents`) reads a `## Référents` section from the **private `offer.md`** and injects a "Références" block into tailored `cv-premium`/`cv-ats` **only when `--offer` is passed** — generic/public runs carry none (privacy by construction). **Never** put referent names/contacts in the public `library/`. Identities live in vault `Borg/300 Entities/People/`; see `[[Velocity Lab]]`.

`.gitignore` must keep a **bare** `application` line. `application/` (trailing slash) only matches a real dir and would fail to ignore the symlink → leaks private data.

### Symlink (recreate if missing / fresh clone)

**Windows warning:** Git-Bash's `ln -s` can silently fall back to a full recursive copy instead of erroring — no warning, exit code 0. Verify with `Get-Item application | Select-Object LinkType,Attributes`; it must show `LinkType: SymbolicLink` and `Attributes` containing `ReparsePoint`, not plain `Directory`. This happened on 2026-08-09.

macOS/Linux:
```bash
cd bobcat88.github.io
ln -s ../career-applications application   # sibling repos under Projects/CV/
git check-ignore application               # must print: application
```

Windows (PowerShell, not Git-Bash):
```powershell
New-Item -ItemType SymbolicLink -Path "application" -Target "..\career-applications"
```

Relative target (`../career-applications`) so both repos move together. Full rule + the parallel rule in `CLAUDE.md` and `career-applications/AGENTS.md`.

## Beads routing rule

Use the Beads database of the repo targeted by the work:
- Public portfolio / factory / generic CV work: track in `bobcat88.github.io/.beads`.
- Private per-company applications / private source captures: track in `career-applications/.beads`.
- Work spanning both public and private repos: track in `bobcat88.github.io/.beads`.

<!-- BEGIN BEADS INTEGRATION v:1 profile:minimal hash:7510c1e2 -->
## Beads Issue Tracker

This project uses **bd (beads)** for issue tracking. Run `bd prime` to see full workflow context and commands.

### Quick Reference

```bash
bd ready              # Find available work
bd show <id>          # View issue details
bd update <id> --claim  # Claim work
bd close <id>         # Complete work
```

### Rules

- Use `bd` for ALL task tracking — do NOT use TodoWrite, TaskCreate, or markdown TODO lists
- Run `bd prime` for detailed command reference and session close protocol
- Use `bd remember` for persistent knowledge — do NOT use MEMORY.md files

**Architecture in one line:** issues live in a local Dolt DB; sync uses `refs/dolt/data` on your git remote; `.beads/issues.jsonl` is a passive export. See https://github.com/gastownhall/beads/blob/main/docs/SYNC_CONCEPTS.md for details and anti-patterns.

## Session Completion

**When ending a work session**, you MUST complete ALL steps below. Work is NOT complete until `git push` succeeds.

**MANDATORY WORKFLOW:**

1. **File issues for remaining work** - Create issues for anything that needs follow-up
2. **Run quality gates** (if code changed) - Tests, linters, builds
3. **Update issue status** - Close finished work, update in-progress items
4. **PUSH TO REMOTE** - This is MANDATORY:
   ```bash
   git pull --rebase
   git push
   git status  # MUST show "up to date with origin"
   ```
5. **Clean up** - Clear stashes, prune remote branches
6. **Verify** - All changes committed AND pushed
7. **Hand off** - Provide context for next session

**CRITICAL RULES:**
- Work is NOT complete until `git push` succeeds
- NEVER stop before pushing - that leaves work stranded locally
- NEVER say "ready to push when you are" - YOU must push
- If push fails, resolve and retry until it succeeds
<!-- END BEADS INTEGRATION -->
