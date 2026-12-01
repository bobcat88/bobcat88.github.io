# Changelog

Every change people using this project would notice is recorded here, newest first, in the
[Keep a Changelog](https://keepachangelog.com/) format. Add the entry in the same merge request as the change.

## [Unreleased]

### Added
- Root `package.json` scripts (`test`, `precommit`, `check:site`, `build:site`, `build:missions`, `build:cv`, `build:all`) and `bun:test` suites in `factory/tests/render.test.mjs` and `factory/tests/build-site.test.mjs` covering scoring boundaries, private-repo enforcement, date immutability, photo gating, chronology retention, CLI parsing, `index.html` SSOT sync idempotency, EN/FR i18n parity, and forbidden-drift validation.
- Build-time `index.html` SSOT injection and strict validation (`factory/build-site.js`, including `--check`), enforced automatically by `precommit` and `.githooks/pre-commit`, plus schema validation in `factory/build-missions.js`.
- Support in `factory/render.js` for sibling `offer-profile.json`, typed frontmatter fields (`include_photo`, `paper`, `cv_location`, `relocation_note`, `ats_max_pages`, `passion_projects`), `--only` and `--paper` CLI flags, proof-ranked skill filtering, full-career `earlierExperience` chronology, and an automated Playwright PDF QA gate (`pdfinfo` page budget, `pdftotext -raw` reading order, horizontal overflow, and 1 MB size limit).

### Changed
- Replaced `johan-proust.webp` with a clean `640x640` EXIF-stripped studio headshot (#5) and rebuilt generic deliverables (`cv/{ats,ats-en,premium,premium-en}`, `case-studies.js`, `missions/missions-data.js`).
- Redesigned `factory/designs/{cv-ats.html,cv-b.html,cv-a.html}` and `factory/templates/{lettre.html,pitch.html}` to a pure single-column/block-flow executive navy system without absolute-positioned bullet artifacts, with valid `@page letter` named pages and EN/FR localization.
- Rebuilt generic ATS and Executive Dossier deliverables (`cv/{ats,ats-en,premium,premium-en}`), `case-studies.js`, and `missions/missions-data.js` from cleaned `library/` SSOT data.
- Synchronized `index.html` with `library/` SSOT via `data-ssot-*` bindings (added current `AI Business Partner` role, aligned previous Retail Banking PMO dates to `Mar 2026 – Aug 2026`, reconciled calibrated `440+ h/year` and `4` Asian markets, removed vendor-specific badges and internal tool names, fixed residual Fr/En drift, enforced explicit dark fallback styling, and enabled EN Executive Dossier downloads).
- Enriched the `arkea-bp-ia` mission dossier, case study, and CV deliverables (`library/{missions,case-studies,experience,skills}.json`, `library/{achievements.md,missions/00-Experience-Arkea-BP-IA.md,missions/00-Dossier-de-competences.md}`, `index.html`) with public-safe Group AI roadmap PMO, ~160 Ops/IT use-case value-scoring matrix, Trusted AI ex ante criteria, entity AI relay & practice-group facilitation, and E2E/14-skill validation details.

### Fixed
- Fixed live `arkea-bp-ia` modal crash (`TypeError: r.map is not a function`) in `library/case-studies.json`, corrected `missions/arkea-bp-ia` table/actions schema in `library/missions.json`, and updated `missions/index.html` so the `Full competency dossier` link switches cleanly to `../cv/premium-en/cv-premium.html` in English.
- Eliminated Chromium Skia PDF text-stream permutation and missing contact/colon/E.164 localization bugs across EN and international CVs.
- Removed hardcoded private company overrides from `factory/render.js` and enforced `application/` symlink boundary checks via `realpathSync`.

### Security
- Gated resume portraits out of ATS CVs by default and out of EN/US/UK/CA/IE/AU/NZ applications unless explicitly opted in.
