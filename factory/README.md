# CV Factory — Project Phoenix

Turn one content library into any career deliverable. Edit content **once** in `../library/`; every output re-renders.

## Design System & Templates
Master files (canonical executive navy system):
- `designs/cv-a.html` — **Dossier de compétences générique** (executive navy header band, multi-page ≤3 A4/Letter). Default `--variant premium` with **no offer**.
- `designs/cv-b.html` — **CV Executive** (executive single-column layout, ≤2 pages). Default `--variant premium` **with an offer**: tailored, up to 5 detailed experiences + `earlierExperience` chronology, offer keywords.
- `designs/cv-ats.html` — **ATS CV** (single-column, selectable text, parser-safe, ≤2 pages, no photo).
- `designs/data.js` — design-preview snapshot; auto-regenerated from `../library/` on generic FR runs.
- `designs/base.css` — A4/Letter page shell + print rules.
- `templates/lettre.html` — cover letter (1 page).
- `templates/pitch.html` — elevator one-pager (1 page).
- `archive/` — archived legacy templates kept for reference.

## Pieces
- `../library/` — SSOT content (`profile.json`, `experience.json`, `skills.json`, `missions.json`, `case-studies.json`).
- `application/` — symlink to private `career-applications` repo (`offer.md` + optional sibling `offer-profile.json`).
- `render.js` — render engine (Bun) with Playwright PDF export & automated QA gate (`pdfinfo` + `pdftotext` + overflow + size check).
- `tests/render.test.mjs` — `bun:test` unit & boundary test suite.
- `build-site.js` — `../library/case-studies.json` → `../case-studies.js`.
- `build-missions.js` — `../library/missions.json` → `../missions/missions-data.js`.

## Usage (`package.json` & Bun)
```bash
bun test                                 # run factory/tests/render.test.mjs
bun run build:cv                         # generic FR & EN (ATS + Dossier) PDFs
bun run build:site                       # rebuild case-study popups
bun run build:missions                   # rebuild per-mission dossier pages
bun run build:all                        # rebuild site + missions + generic CVs

# Tailored application bundle (must resolve inside application/):
bun factory/render.js --variant ats --offer application/<co>/<role>/offer.md --pdf
bun factory/render.js --variant premium --offer application/<co>/<role>/offer.md --only cv,lm --paper letter --pdf
```

### CLI Flags
- `--variant <ats|premium>`: CV variant (default `ats`).
- `--offer <path>`: path to `offer.md` inside `application/` (enforces private-output boundary).
- `--lang <fr|en>`: override language (default `offer.md` `lang:` or `fr`).
- `--paper <a4|letter>`: paper size (default `offer.md` `paper:` or `a4`).
- `--only <list>`: comma-separated subset: `cv`, `ats`, `lm`, `pitch`, `all`.
- `--pdf`: export PDF via Playwright + run QA gate.
- `--no-qa`: skip automated PDF QA gate.
