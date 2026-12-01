import { describe, expect, test } from "bun:test";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import {
  STRINGS,
  hasWholeTerm,
  stripOfferAnalysisSections,
  parseFrontmatter,
  validateOfferOverrides,
  resolveOfferPath,
  shouldIncludePhoto,
  parseSection,
  parseArgs,
  parseSkills,
  selectExperiences,
  selectHeadlineMetrics,
  compileCvData,
} from "../render.js";

const ROOT = join(import.meta.dir, "..", "..");
const profile = JSON.parse(readFileSync(join(ROOT, "library/profile.json"), "utf8"));
const experienceLib = JSON.parse(readFileSync(join(ROOT, "library/experience.json"), "utf8"));
const skillsLib = JSON.parse(readFileSync(join(ROOT, "library/skills.json"), "utf8"));

describe("word-boundary scoring", () => {
  test("hasWholeTerm does not match substrings like 'ai' in 'detail' or 'main'", () => {
    expect(hasWholeTerm("detail and main tasks", "ai")).toBe(false);
    expect(hasWholeTerm("material and ia-free", "ia")).toBe(true);
    expect(hasWholeTerm("building ai agents with python", "ai")).toBe(true);
    expect(hasWholeTerm("rest apis and mcp", "mcp")).toBe(true);
  });
});

describe("stripOfferAnalysisSections", () => {
  test("drops Fit analysis and Gaps prose while preserving ### ATS keywords", () => {
    const raw = [
      "## Mission",
      "Lead PMO governance.",
      "## Fit analysis",
      "Strong match on Thales.",
      "### ATS keywords",
      "PMO, Governance, Power BI",
      "## Gaps",
      "No SAP.",
      "## Requirements",
      "Python and REST APIs.",
    ].join("\n");
    const stripped = stripOfferAnalysisSections(raw);
    expect(stripped).toContain("Lead PMO governance.");
    expect(stripped).toContain("Python and REST APIs.");
    expect(stripped).toContain("PMO, Governance, Power BI");
    expect(stripped).not.toContain("Strong match on Thales.");
    expect(stripped).not.toContain("No SAP.");
  });
});

describe("parseFrontmatter", () => {
  test("parses booleans and trims strings", () => {
    const meta = parseFrontmatter("---\nlang: en\npassion_projects: false\ninclude_photo: true\n---");
    expect(meta.lang).toBe("en");
    expect(meta.passion_projects).toBe(false);
    expect(meta.include_photo).toBe(true);
  });
});

describe("validateOfferOverrides", () => {
  test("throws on immutable factual fields", () => {
    for (const key of ["period", "startDate", "endDate", "company", "kind"]) {
      expect(() =>
        validateOfferOverrides({ experienceOverrides: { thales: { [key]: "bad" } } })
      ).toThrow();
    }
    expect(() =>
      validateOfferOverrides({ experienceOverrides: { thales: { role: "PMO" } } })
    ).not.toThrow();
  });
});

describe("resolveOfferPath", () => {
  test("rejects paths escaping application/", () => {
    expect(() => resolveOfferPath("library/profile.json", ROOT)).toThrow();
    expect(() => resolveOfferPath("../outside.md", ROOT)).toThrow();
  });

  test("accepts an existing offer.md inside application/ when symlink exists", () => {
    const appDir = join(ROOT, "application");
    if (!existsSync(appDir)) return;
    const sample = "application/thales/responsable-projet-delivery-cm-2026-04-28/offer.md";
    if (existsSync(join(ROOT, sample))) {
      expect(resolveOfferPath(sample, ROOT)).toContain("career-applications");
    }
  });
});

describe("shouldIncludePhoto", () => {
  test("always false for ATS, false default for EN/US/SpaceX, obeys explicit opt-in, true for generic FR", () => {
    expect(shouldIncludePhoto({ variant: "ats", lang: "fr" })).toBe(false);
    expect(shouldIncludePhoto({ variant: "ats", lang: "fr", offerMeta: { include_photo: true } })).toBe(false);
    expect(shouldIncludePhoto({ variant: "premium", lang: "en" })).toBe(false);
    expect(shouldIncludePhoto({ variant: "premium", lang: "fr", offerMeta: { country: "USA" } })).toBe(false);
    expect(shouldIncludePhoto({ variant: "premium", lang: "fr", offerMeta: { company: "SpaceX" } })).toBe(false);
    expect(shouldIncludePhoto({ variant: "premium", lang: "en", offerMeta: { include_photo: true } })).toBe(true);
    expect(shouldIncludePhoto({ variant: "premium", lang: "fr" })).toBe(true);
  });
});

describe("international contact, colon, and languages", () => {
  test("uses E.164 phone, bobcat88.github.io, and language-specific colon", () => {
    expect(STRINGS.en.colon).toBe(": ");
    expect(STRINGS.fr.colon).toBe(" : ");

    const dataEn = compileCvData({
      profile,
      experienceLib,
      skillsLib,
      lang: "en",
      variant: "ats",
      isTailored: false,
    });
    const phoneRow = dataEn.contact.find(c => c[0] === "Phone");
    const portfolioRow = dataEn.contact.find(c => c[0] === "Portfolio");
    expect(phoneRow[1]).toBe("+33 7 45 65 45 82");
    expect(portfolioRow[1]).toBe("bobcat88.github.io");
    expect(dataEn.languages[0][0]).toBe("English");
  });
});

describe("full-career chronology & training exclusion", () => {
  test("sorts reverse-chronologically, excludes epsi by default, and populates earlierExperience on tailored runs", () => {
    const generic = selectExperiences({ exps: experienceLib, isTailored: false });
    expect(generic.earlier).toEqual([]);
    expect(generic.detailed.some(e => e.id === "epsi")).toBe(false);
    for (let i = 1; i < generic.detailed.length; i++) {
      expect(generic.detailed[i - 1].startDate >= generic.detailed[i].startDate).toBe(true);
    }

    const tailored = selectExperiences({
      exps: experienceLib,
      offerScoringText: "PMO Governance Thales Arkea",
      isTailored: true,
      curLang: "fr",
    });
    expect(tailored.detailed.length).toBeLessThanOrEqual(5);
    expect(tailored.earlier.length).toBeGreaterThan(0);
    expect(tailored.earlier.some(e => e.id === "epsi")).toBe(false);
  });
});

describe("proof-ranked skills & headlineMetrics reconciliation", () => {
  test("surfaces Python, MCP, REST APIs, Power BI for AI/API offers", () => {
    const { groups } = parseSkills(
      skillsLib,
      "en",
      "We need Python, MCP, REST API, and Power BI.",
      5
    );
    const allTop = groups.flatMap(g => g[1]).join(" | ");
    expect(allTop).toContain("Python");
    expect(allTop).toContain("MCP");
    expect(allTop).toContain("REST API");
    expect(allTop).toContain("Power BI");
  });

  test("excludes orphan Diadom metric when diadom is not in selected detailed experience", () => {
    const metrics = selectHeadlineMetrics({
      profile,
      detailedExpIds: new Set(["thales", "arkea", "shuhan"]),
      curLang: "en",
    });
    expect(metrics.some(m => m[2].includes("Diadom"))).toBe(false);
    expect(metrics.some(m => m[2].includes("Thales"))).toBe(true);
  });
});

describe("parseSection & parseArgs", () => {
  test("parseSection captures nested ### under ##", () => {
    const md = "## Fit analysis\nTop line\n### ATS keywords\nPMO, SQL\n## Next\nOther";
    const sec = parseSection(md, "Fit analysis");
    expect(sec).toContain("Top line");
    expect(sec).toContain("### ATS keywords");
    expect(sec).not.toContain("Other");
  });

  test("parseArgs rejects unknown flags", () => {
    expect(() => parseArgs(["--unknown-flag"])).toThrow();
    expect(parseArgs(["--variant", "ats", "--only", "cv,lm"]).only).toBe("cv,lm");
  });
});
