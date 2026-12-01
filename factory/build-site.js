#!/usr/bin/env bun
// build-site.js — generate site case-study data & synchronize index.html with library/ SSOT.
// Reads library/{case-studies,profile,experience}.json → writes ./case-studies.js and syncs ./index.html.
// Usage:
//   bun factory/build-site.js           # rebuild case-studies.js & sync/validate index.html
//   bun factory/build-site.js --check   # verify zero drift without modifying files (exit 1 on mismatch)

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");

const FORBIDDEN_SITE_PATTERNS = [
  { label: "GitNexus", rx: /\bGitNexus\b/ },
  { label: "GSD", rx: /\bGSD\b/ },
  { label: "RTK", rx: /\bRTK\b/ },
  { label: "Anthropic", rx: /\bAnthropic\b/i },
  { label: "anthropic-logo-chip", rx: /anthropic-logo-chip/ },
  { label: "PnL +35%", rx: /PnL\s*\+35%/ },
  { label: "45-50", rx: /45-50\s*k€/ },
  { label: "31-135", rx: /31-135\s*k€/ },
  { label: "2 760", rx: /2[\s\u00a0]?760\s*h/ },
  { label: "7 marchés", rx: /7\s+marchés/i },
  { label: "7 pays", rx: /7\s+pays/i },
  { label: "7 countries", rx: /7\s+countries/i },
  { label: "johanproust@gmail.com", rx: /johanproust@gmail\.com/i },
  { label: "reading altitude", rx: /reading altitude/i },
  { label: "doesn't subject", rx: /doesn't subject/i },
  { label: "Disponible dès maintenant", rx: /Disponible dès maintenant/i },
  { label: "Available now", rx: /Available now/i },
  { label: "LinkedIn Learning", rx: /LinkedIn Learning/i },
];

export function formatDashPeriod(period) {
  return String(period || "")
    .replace(/\s*[–—]\s*/g, " — ")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractEnDictionary(html) {
  const m = String(html).match(/var EN\s*=\s*(\{[^\r\n]*?\});/);
  if (!m) {
    throw new Error("Could not find `var EN = {...};` in index.html");
  }
  const base = JSON.parse(m[1]);
  const assignRx = /Object\.assign\(EN,\s*(\{[\s\S]*?\})\);/g;
  for (const am of String(html).matchAll(assignRx)) {
    Object.assign(base, new Function("return " + am[1])());
  }
  return base;
}

function replaceEnDictionary(html, enDict) {
  const serialized = `var EN = ${JSON.stringify(enDict)};`;
  let out = String(html).replace(/var EN\s*=\s*\{[^\r\n]*?\};/, serialized);
  out = out.replace(/(?:\r?\n)?[ \t]*Object\.assign\(EN,\s*\{[\s\S]*?\}\);/g, "");
  return out;
}

export function validateCaseStudies(caseStudies, indexHtml) {
  const cases = caseStudies?.cases;
  if (!cases || typeof cases !== "object") {
    throw new Error("case-studies.json missing `cases` object");
  }
  for (const [key, c] of Object.entries(cases)) {
    for (const reqField of ["kicker", "role", "context"]) {
      if (!c?.[reqField]?.fr || !c?.[reqField]?.en) {
        throw new Error(`Case "${key}" missing bilingual "${reqField}.{fr,en}"`);
      }
    }
    for (const arrField of ["approach", "results", "deliverables"]) {
      if (c[arrField] !== undefined) {
        if (!Array.isArray(c[arrField]?.fr) || !Array.isArray(c[arrField]?.en)) {
          throw new Error(`Case "${key}" field "${arrField}.{fr,en}" must contain arrays`);
        }
      }
    }
  }
  if (indexHtml) {
    const htmlOnly = String(indexHtml).replace(/<script\b[\s\S]*?<\/script>/gi, "");
    for (const m of htmlOnly.matchAll(/\bdata-case="([^"]+)"/g)) {
      const id = m[1];
      if (!cases[id]) {
        throw new Error(`index.html references unknown data-case="${id}" missing from case-studies.json`);
      }
    }
  }
}

function createExpAnchorRx() {
  return /<(span|div|p)\b([^>]*\bdata-ssot-exp="([^"]+)"[^>]*)>([\s\S]*?)<\/\1>/g;
}

export function syncIndexHtml({ html, profile, experienceLib }) {
  const eol = String(html).includes("\r\n") ? "\r\n" : "\n";
  const enDict = extractEnDictionary(html);
  const expMap = new Map((experienceLib || []).map(e => [e.id, e]));
  let out = String(html);

  // 1. Sync JSON-LD Person schema
  const schemaRx = /(<script id="schema-person" type="application\/ld\+json">)([\s\S]*?)(<\/script>)/;
  const sm = out.match(schemaRx);
  if (sm) {
    const schema = JSON.parse(sm[2]);
    const siteUrl = profile.contact?.site || profile.contact?.portfolio || schema.url;
    schema.name = profile.identity?.fullNameEn || profile.identity?.fullName || schema.name;
    schema.url = siteUrl;
    schema.image = new URL("johan-proust.webp", siteUrl).href;
    if (profile.contact?.linkedin) schema.sameAs = [profile.contact.linkedin];
    const city = String(profile.identity?.location || "Brest").split(",")[0].trim();
    schema.address = { "@type": "PostalAddress", addressLocality: city, addressCountry: "FR" };
    schema.knowsLanguage = ["fr", "en"];
    const formatted = JSON.stringify(schema, null, 2)
      .split("\n")
      .map(line => "    " + line)
      .join(eol);
    out = out.replace(schemaRx, `$1${eol}${formatted}${eol}    $3`);
  }

  // 2. Sync data-ssot-exp timeline & STAR periods in both FR HTML and EN dict
  const expRx = createExpAnchorRx();
  out = out.replace(expRx, (full, tag, attrs, expId) => {
    const exp = expMap.get(expId);
    if (!exp) {
      throw new Error(`index.html references unknown data-ssot-exp="${expId}"`);
    }
    const sFr = attrs.match(/\bdata-ssot-suffix-fr="([^"]*)"/)?.[1] || "";
    const sEn = attrs.match(/\bdata-ssot-suffix-en="([^"]*)"/)?.[1] || "";
    const i18nKey = attrs.match(/\bdata-i18n="([^"]+)"/)?.[1];
    const frText = formatDashPeriod(exp.period.fr) + sFr;
    const enText = formatDashPeriod(exp.period.en) + sEn;
    if (i18nKey && i18nKey in enDict) {
      enDict[i18nKey] = enText;
    }
    return `<${tag}${attrs}>${frText}</${tag}>`;
  });

  // 3. Sync experienceYears and internationalYears counters/badges & meta descriptions
  const expYears = profile.summary?.experienceYears;
  const intlYears = profile.summary?.internationalYears;

  const metricRx = /<(span|div|p)\b([^>]*\bdata-ssot-metric="([^"]+)"[^>]*)>([\s\S]*?)<\/\1>/g;
  out = out.replace(metricRx, (full, tag, attrs, metricKey, inner) => {
    const iconMatch = inner.match(/^(\s*<i\b[^>]*><\/i>\s*)/i);
    const prefix = iconMatch ? iconMatch[1] : "";
    const i18nKey = attrs.match(/\bdata-i18n="([^"]+)"/)?.[1];

    if (metricKey === "experienceYears" && expYears != null) {
      if (i18nKey === "i012") {
        enDict.i012 = `${expYears} years of experience`;
        return `<${tag}${attrs}>${prefix}${expYears} ans d'expérience</${tag}>`;
      }
      if (i18nKey === "i353") {
        enDict.i353 = `${expYears} years`;
        return `<${tag}${attrs}>${prefix}${expYears} ans</${tag}>`;
      }
      if (!i18nKey) {
        return `<${tag}${attrs}>${prefix}${expYears}</${tag}>`;
      }
    }

    if (metricKey === "internationalYears" && intlYears != null) {
      if (i18nKey === "i013") {
        enDict.i013 = `${intlYears} years in Asia`;
        return `<${tag}${attrs}>${prefix}${intlYears} ans en Asie</${tag}>`;
      }
      if (i18nKey === "i355") {
        enDict.i355 = `${intlYears} years`;
        return `<${tag}${attrs}>${prefix}${intlYears} ans</${tag}>`;
      }
      if (i18nKey === "i307") {
        enDict.i307 = `${intlYears} years as an expat in Asia`;
        return `<${tag}${attrs}>${prefix}${intlYears} ans d'expatriation en Asie</${tag}>`;
      }
    }
    return full;
  });

  if (expYears != null) {
    out = out
      .replace(/(\b)\d+(\s+ans d'expérience)/g, `$1${expYears}$2`)
      .replace(/(\b)\d+(\s+years' experience)/g, `$1${expYears}$2`);
  }

  return replaceEnDictionary(out, enDict);
}

export function validateSiteIntegrity({ html, profile, experienceLib, caseStudies }) {
  validateCaseStudies(caseStudies, html);
  const enDict = extractEnDictionary(html);
  const enKeys = new Set(Object.keys(enDict));

  // 1. 1:1 data-i18n <-> EN bijection
  const htmlKeys = new Set([...String(html).matchAll(/data-i18n="([^"]+)"/g)].map(m => m[1]));
  const missing = [...htmlKeys].filter(k => !enKeys.has(k));
  const orphan = [...enKeys].filter(k => !htmlKeys.has(k));
  if (missing.length || orphan.length) {
    throw new Error(
      `i18n parity error: missing=[${missing.join(",")}] orphan=[${orphan.join(",")}]`
    );
  }

  // 2. Verify every experience.json ID is covered by data-ssot-exp and matches period
  const expMap = new Map((experienceLib || []).map(e => [e.id, e]));
  const seenExpIds = new Set();
  const expRx = createExpAnchorRx();
  for (const m of String(html).matchAll(expRx)) {
    const [, , attrs, expId, inner] = m;
    const exp = expMap.get(expId);
    if (!exp) throw new Error(`Unknown data-ssot-exp="${expId}"`);
    seenExpIds.add(expId);
    const sFr = attrs.match(/\bdata-ssot-suffix-fr="([^"]*)"/)?.[1] || "";
    const sEn = attrs.match(/\bdata-ssot-suffix-en="([^"]*)"/)?.[1] || "";
    const expectedFr = formatDashPeriod(exp.period.fr) + sFr;
    const expectedEn = formatDashPeriod(exp.period.en) + sEn;
    if (inner.trim() !== expectedFr) {
      throw new Error(`SSOT period drift (FR) for "${expId}": got "${inner.trim()}", expected "${expectedFr}"`);
    }
    const i18nKey = attrs.match(/\bdata-i18n="([^"]+)"/)?.[1];
    if (i18nKey && enDict[i18nKey] !== expectedEn) {
      throw new Error(`SSOT period drift (EN:${i18nKey}) for "${expId}": got "${enDict[i18nKey]}", expected "${expectedEn}"`);
    }
  }
  for (const exp of experienceLib || []) {
    if (!seenExpIds.has(exp.id)) {
      throw new Error(`Missing data-ssot-exp anchor in index.html for experience "${exp.id}"`);
    }
  }

  // 3. Validate JSON-LD and all inline <script> syntax
  const schemaMatch = String(html).match(/<script id="schema-person" type="application\/ld\+json">([\s\S]*?)<\/script>/);
  if (!schemaMatch) throw new Error("Missing #schema-person JSON-LD script in index.html");
  const schema = JSON.parse(schemaMatch[1]);
  const expectedName = profile.identity?.fullNameEn || profile.identity?.fullName;
  const expectedUrl = profile.contact?.site || profile.contact?.portfolio;
  if (schema.name !== expectedName) {
    throw new Error(`JSON-LD name "${schema.name}" !== "${expectedName}"`);
  }
  if (schema.url !== expectedUrl) {
    throw new Error(`JSON-LD url "${schema.url}" !== "${expectedUrl}"`);
  }
  if (profile.contact?.linkedin && (!Array.isArray(schema.sameAs) || !schema.sameAs.includes(profile.contact.linkedin))) {
    throw new Error(`JSON-LD sameAs missing "${profile.contact.linkedin}"`);
  }

  const inlineScripts = [...String(html).matchAll(/<script(?![^>]*type="application\/ld\+json")(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/g)];
  for (const m of inlineScripts) {
    new Function(m[1]);
  }

  // 4. Validate mailto consistency
  const expectedEmail = profile.contact?.email;
  if (expectedEmail) {
    for (const m of String(html).matchAll(/href="mailto:([^?"']+)/gi)) {
      if (m[1] !== expectedEmail) {
        throw new Error(`Stale mailto link "${m[1]}" !== "${expectedEmail}"`);
      }
    }
  }

  // 5. Forbidden drift tokens scan
  for (const { label, rx } of FORBIDDEN_SITE_PATTERNS) {
    if (rx.test(html)) {
      throw new Error(`Forbidden drift pattern "${label}" found in index.html`);
    }
  }
}

export function buildCaseStudiesJs(caseStudies) {
  const data = { labels: caseStudies.labels, cases: caseStudies.cases };
  return `// GENERATED by factory/build-site.js from library/case-studies.json — do not edit by hand.\nwindow.CASE_STUDIES = ${JSON.stringify(data, null, 2)};\n`;
}

function main() {
  const checkOnly = Bun.argv.slice(2).includes("--check");
  const caseStudies = JSON.parse(readFileSync(join(ROOT, "library/case-studies.json"), "utf8"));
  const profile = JSON.parse(readFileSync(join(ROOT, "library/profile.json"), "utf8"));
  const experienceLib = JSON.parse(readFileSync(join(ROOT, "library/experience.json"), "utf8"));

  const indexPath = join(ROOT, "index.html");
  const caseJsPath = join(ROOT, "case-studies.js");
  const currentHtml = readFileSync(indexPath, "utf8");
  const syncedHtml = syncIndexHtml({ html: currentHtml, profile, experienceLib });
  const expectedCaseJs = buildCaseStudiesJs(caseStudies);

  validateSiteIntegrity({ html: syncedHtml, profile, experienceLib, caseStudies });

  if (checkOnly) {
    const currentCaseJs = existsSync(caseJsPath) ? readFileSync(caseJsPath, "utf8") : "";
    const norm = s => s.replace(/\r\n/g, "\n");
    if (norm(currentHtml) !== norm(syncedHtml)) {
      throw new Error("SSOT drift check failed: index.html is out of sync with library/. Run `bun factory/build-site.js`.");
    }
    if (norm(currentCaseJs) !== norm(expectedCaseJs)) {
      throw new Error("SSOT drift check failed: case-studies.js is out of sync. Run `bun factory/build-site.js`.");
    }
    console.log("✓ Site SSOT check passed (index.html + case-studies.js in sync, 0 errors)");
    return;
  }

  writeFileSync(caseJsPath, expectedCaseJs);
  writeFileSync(indexPath, syncedHtml);
  console.log("✓ Site case-studies ->", caseJsPath, `(${Object.keys(caseStudies.cases).length} cases)`);
  console.log("✓ Synced & validated ->", indexPath);
}

if (import.meta.main) {
  main();
}
