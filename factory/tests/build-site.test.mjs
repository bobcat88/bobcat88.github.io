import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  formatDashPeriod,
  extractEnDictionary,
  validateCaseStudies,
  syncIndexHtml,
  validateSiteIntegrity,
} from "../build-site.js";

const ROOT = join(import.meta.dir, "..", "..");
const profile = JSON.parse(readFileSync(join(ROOT, "library/profile.json"), "utf8"));
const experienceLib = JSON.parse(readFileSync(join(ROOT, "library/experience.json"), "utf8"));
const caseStudies = JSON.parse(readFileSync(join(ROOT, "library/case-studies.json"), "utf8"));
const rawHtml = readFileSync(join(ROOT, "index.html"), "utf8");

describe("build-site SSOT sync & validation", () => {
  test("syncIndexHtml is strictly idempotent", () => {
    const pass1 = syncIndexHtml({ html: rawHtml, profile, experienceLib });
    const pass2 = syncIndexHtml({ html: pass1, profile, experienceLib });
    expect(pass2).toBe(pass1);
  });

  test("propagates updated experience period into both FR HTML and EN dictionary", () => {
    const clonedExps = experienceLib.map(e =>
      e.id === "arkea"
        ? { ...e, period: { fr: "Mars 2026 – Oct. 2026", en: "Mar 2026 – Oct 2026" } }
        : e
    );
    const updated = syncIndexHtml({ html: rawHtml, profile, experienceLib: clonedExps });
    expect(updated).toContain("Mars 2026 — Oct. 2026");
    expect(updated).toContain("Mars 2026 — Oct. 2026 · Brest");
    const enDict = extractEnDictionary(updated);
    expect(enDict.i204).toBe("Mar 2026 — Oct 2026");
    expect(enDict.i150).toBe("Mar 2026 — Oct 2026 · Brest");
  });

  test("propagates updated profile experienceYears and linkedin URL into HTML, EN dict, and JSON-LD", () => {
    const clonedProfile = structuredClone(profile);
    clonedProfile.summary.experienceYears = 14;
    clonedProfile.contact.linkedin = "https://www.linkedin.com/in/johan-proust-test/";

    const updated = syncIndexHtml({ html: rawHtml, profile: clonedProfile, experienceLib });
    expect(updated).toContain(">14</div>");
    expect(updated).toContain("14 ans d'expérience");
    expect(extractEnDictionary(updated).i012).toBe("14 years of experience");
    const schemaMatch = updated.match(/<script id="schema-person" type="application\/ld\+json">([\s\S]*?)<\/script>/);
    const schema = JSON.parse(schemaMatch[1]);
    expect(schema.sameAs).toContain("https://www.linkedin.com/in/johan-proust-test/");
  });

  test("validateCaseStudies rejects non-array approach/results or missing data-case target", () => {
    const badApproach = structuredClone(caseStudies);
    badApproach.cases["arkea-bp-ia"].approach.fr = "string instead of array";
    expect(() => validateCaseStudies(badApproach, rawHtml)).toThrow();

    const missingHtml = rawHtml + '\n<button data-case="nonexistent-case"></button>';
    expect(() => validateCaseStudies(caseStudies, missingHtml)).toThrow();
  });

  test("validateSiteIntegrity rejects missing EN keys, orphan EN keys, and forbidden drift strings", () => {
    const synced = syncIndexHtml({ html: rawHtml, profile, experienceLib });

    const missingEn = synced.replace('"i000":"Your challenges",', "");
    expect(() => validateSiteIntegrity({ html: missingEn, profile, experienceLib, caseStudies })).toThrow();

    const orphanEn = synced.replace('"i000":"Your challenges",', '"i999":"Orphan","i000":"Your challenges",');
    expect(() => validateSiteIntegrity({ html: orphanEn, profile, experienceLib, caseStudies })).toThrow();

    const badTokenHtml = synced.replace("<!-- Vision -->", "<!-- Vision GitNexus -->");
    expect(() => validateSiteIntegrity({ html: badTokenHtml, profile, experienceLib, caseStudies })).toThrow();
  });

  test("live repo files pass validateSiteIntegrity cleanly", () => {
    const synced = syncIndexHtml({ html: rawHtml, profile, experienceLib });
    expect(() => validateSiteIntegrity({ html: synced, profile, experienceLib, caseStudies })).not.toThrow();
    expect(formatDashPeriod("Sept. 2026 – Présent")).toBe("Sept. 2026 — Présent");
  });
});
