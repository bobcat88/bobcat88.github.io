# Changelog

Every change people using this project would notice is recorded here, newest first, in the
[Keep a Changelog](https://keepachangelog.com/) format. Add the entry in the same merge request as the change.

## [Unreleased]

### Added
- Root `package.json` scripts (`test`, `precommit`, `build:site`, `build:missions`, `build:cv`, `build:all`) and `bun:test` unit suite in `factory/tests/render.test.mjs` covering scoring boundaries, private-repo enforcement, date immutability, photo gating, chronology retention, and CLI parsing.
- Support in `factory/render.js` for sibling `offer-profile.json`, typed frontmatter fields (`include_photo`, `paper`, `cv_location`, `relocation_note`, `ats_max_pages`, `passion_projects`), `--only` and `--paper` CLI flags, proof-ranked skill filtering, full-career `earlierExperience` chronology, and an automated Playwright PDF QA gate (`pdfinfo` page budget, `pdftotext -raw` reading order, horizontal overflow, and 1 MB size limit).

### Changed
- Redesigned `factory/designs/{cv-ats.html,cv-b.html,cv-a.html}` and `factory/templates/{lettre.html,pitch.html}` to a pure single-column/block-flow executive navy system without absolute-positioned bullet artifacts, with valid `@page letter` named pages and EN/FR localization.
- Rebuilt generic ATS and Executive Dossier deliverables (`cv/{ats,ats-en,premium,premium-en}`), `case-studies.js`, and `missions/missions-data.js` from cleaned `library/` SSOT data.
- Synchronized `index.html` with `library/` SSOT (added current `AI Business Partner` role, closed previous Retail Banking PMO dates to Sep 2026, reconciled calibrated `440+ h/year` and `4` Asian markets, removed vendor-specific badges and internal tool names, and enabled EN Executive Dossier downloads).

### Fixed
- Eliminated Chromium Skia PDF text-stream permutation and missing contact/colon/E.164 localization bugs across EN and international CVs.
- Removed hardcoded private company overrides from `factory/render.js` and enforced `application/` symlink boundary checks via `realpathSync`.

### Security
- Gated resume portraits out of ATS CVs by default and out of EN/US/UK/CA/IE/AU/NZ applications unless explicitly opted in.
