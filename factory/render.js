#!/usr/bin/env bun
// render.js — CV Factory render engine (Project Phoenix).
// Reads library/ content -> injects into an HTML template -> optional print-to-PDF + QA gate.
//
// Usage:
//   bun factory/render.js --variant ats                       # generic ATS CV
//   bun factory/render.js --variant premium                   # generic Dossier de Compétences
//   bun factory/render.js --variant ats --offer application/<co>/<role>/offer.md --pdf
//   bun factory/render.js --variant premium --offer application/<co>/<role>/offer.md --only cv,lm --pdf

import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  copyFileSync,
  existsSync,
  lstatSync,
  realpathSync,
  unlinkSync,
  statSync,
} from "node:fs";
import { join, dirname, resolve, relative, isAbsolute } from "node:path";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const ROOT = join(import.meta.dir, "..");

const FORBIDDEN_EXPERIENCE_OVERRIDE_KEYS = new Set([
  "period",
  "startDate",
  "endDate",
  "company",
  "kind",
]);

const KNOWN_CLI_FLAGS = new Set([
  "variant",
  "offer",
  "lang",
  "pdf",
  "only",
  "paper",
  "no-qa",
  "help",
]);

// --- i18n -------------------------------------------------------------------
export function isForeignOffer(country) {
  if (!country) return false;
  const normalized = String(country)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
  return normalized !== "" && normalized !== "france";
}

export function normalizeLang(v) {
  const s = String(v || "fr").toLowerCase();
  return s.startsWith("en") ? "en" : "fr";
}

export const STRINGS = {
  fr: {
    profile: "Profil",
    keyResults: "Résultats clés",
    skills: "Compétences",
    experience: "Expérience professionnelle",
    experienceShort: "Expérience",
    experienceCont: "(suite)",
    education: "Formation",
    languages: "Langues",
    personalProjects: "Projets personnels IA / data",
    references: "Références",
    detailedTrack: "Parcours détaillé",
    skillsByDomain: "Compétences par domaine",
    educationLanguages: "Formation & Langues",
    docKind: "Dossier de compétences",
    resumeTitleAts: "CV ATS",
    resumeTitlePremium: "CV",
    dossierTitle: "Dossier de Compétences",
    colon: " : ",
    quoteOpen: "« ",
    quoteClose: " »",
    contactLabels: {
      location: "Localisation",
      phone: "Téléphone",
      email: "Email",
      linkedin: "LinkedIn",
      portfolio: "Portfolio",
      citizenship: "Citoyenneté",
      residence: "Résidence actuelle",
      relocation: "Mobilité",
    },
    factsExperience: "Expérience",
    factsAsiaExpat: "Asie · Expat",
    factsBilingual: "Bilingue Biz",
    factsManaged: "Pilotés",
    yearsSuffix: "ans",
    sections: {
      hook: "Angle lettre / pitch",
      fit: "Fit analysis",
      value: "Angle de positionnement",
      letter: "Lettre de motivation",
    },
    letter: {
      recipient: "Madame, Monsieur, le Responsable du Recrutement",
      company: "votre organisation",
      title: "ce poste",
      subject: "Objet : candidature,",
      greeting: "Madame, Monsieur,",
      closing: "Cordialement,",
      wouldLike: "Je serais ravi d'échanger sur la manière dont je peux contribuer à",
      availabilityPrefix: "Disponible",
      priorityNote: "j'attache plus d'importance à l'adéquation de la mission qu'au format.",
      salaryLead: "Ma prétention salariale se situe autour de",
      regards:
        "Dans l'attente de votre retour, je vous prie d'agréer, Madame, Monsieur, l'expression de mes salutations distinguées.",
      defaultHook: "Je souhaite proposer ma candidature pour ce rôle.",
      defaultFit:
        "Mon parcours PMO / Business Analyst couvre le cadrage, le pilotage et la livraison de projets transverses.",
      defaultValue:
        "J'apporte une capacité directement mobilisable : clarifier les besoins, sécuriser la livraison et fédérer les parties prenantes.",
    },
    pitch: {
      pitch30: "Pitch 30 secondes",
      proofPoints: "3 preuves",
      whatISolve: "Ce que je résous",
      whatImLookingFor: "Ce que je cherche",
    },
    dateLocale: "fr-FR",
  },
  en: {
    profile: "Profile",
    keyResults: "Key Results",
    skills: "Skills",
    experience: "Professional Experience",
    experienceShort: "Experience",
    experienceCont: "(cont'd)",
    education: "Education",
    languages: "Languages",
    personalProjects: "Personal AI / Data Projects",
    references: "References",
    detailedTrack: "Detailed Track Record",
    skillsByDomain: "Skills by Domain",
    educationLanguages: "Education & Languages",
    docKind: "Skills Portfolio",
    resumeTitleAts: "Resume (ATS)",
    resumeTitlePremium: "Resume",
    dossierTitle: "Skills Portfolio",
    colon: ": ",
    quoteOpen: '"',
    quoteClose: '"',
    contactLabels: {
      location: "Location",
      phone: "Phone",
      email: "Email",
      linkedin: "LinkedIn",
      portfolio: "Portfolio",
      citizenship: "Citizenship",
      residence: "Current residence",
      relocation: "Relocation",
    },
    factsExperience: "Experience",
    factsAsiaExpat: "Asia · Expat",
    factsBilingual: "Bilingual, business-fluent",
    factsManaged: "Managed",
    yearsSuffix: "years",
    sections: {
      hook: "Letter / pitch angle",
      fit: "Fit analysis",
      value: "Positioning angle",
      letter: "Cover Letter",
    },
    letter: {
      recipient: "Dear Hiring Manager",
      company: "your organization",
      title: "this role",
      subject: "Subject: Application -",
      greeting: "Dear Hiring Manager,",
      closing: "Sincerely,",
      wouldLike: "I would welcome the opportunity to discuss how I can contribute to",
      availabilityPrefix: "Available",
      priorityNote: "I place more importance on the fit of the mission than on the contract format.",
      salaryLead: "My salary expectation is around",
      regards: "Thank you for considering my application. I look forward to hearing from you.",
      defaultHook: "I would like to apply for this role.",
      defaultFit:
        "My PMO / Business Analyst track record covers framing, steering and delivery of cross-functional projects.",
      defaultValue:
        "I bring a directly mobilizable capability: clarifying needs, securing delivery and aligning stakeholders.",
    },
    pitch: {
      pitch30: "30-Second Pitch",
      proofPoints: "3 Proof Points",
      whatISolve: "What I Solve",
      whatImLookingFor: "What I'm Looking For",
    },
    dateLocale: "en-US",
  },
};

const TEMPLATE_I18N = {
  ats: {
    en: [
      ['<html lang="fr">', '<html lang="en">'],
      ["<title>Johan Proust — CV ATS</title>", "<title>Johan Proust — Resume (ATS)</title>"],
      ["<h2>Profil</h2>", "<h2>Profile</h2>"],
      ["<h2>Résultats clés</h2>", "<h2>Key Results</h2>"],
      ["<h2>Compétences</h2>", "<h2>Skills</h2>"],
      ["<h2>Expérience professionnelle</h2>", "<h2>Professional Experience</h2>"],
      ["<h2>Formation</h2>", "<h2>Education</h2>"],
      ["Projets personnels IA / data", "Personal AI / Data Projects"],
      ["<h2>Langues</h2>", "<h2>Languages</h2>"],
      ["<h2>Références</h2>", "<h2>References</h2>"],
    ],
  },
  premium: {
    en: [
      ['<html lang="fr">', '<html lang="en">'],
      ["<title>Johan Proust — CV Executive</title>", "<title>Johan Proust — Resume</title>"],
      ["<h2>Profil</h2>", "<h2>Profile</h2>"],
      ["<h2>Résultats clés</h2>", "<h2>Key Results</h2>"],
      [">Formation</h3>", ">Education</h3>"],
      [">Langues</h3>", ">Languages</h3>"],
      ["<h2>Expérience <span", "<h2>Experience <span"],
      ["<h2>Expérience</h2>", "<h2>Experience</h2>"],
      [">(suite)<", ">(cont'd)<"],
      ["Projets personnels IA / data", "Personal AI / Data Projects"],
      ["<h2>Références</h2>", "<h2>References</h2>"],
    ],
  },
  dossier: {
    en: [
      ['<html lang="fr">', '<html lang="en">'],
      ["<title>Johan Proust — CV (A · Header Band)</title>", "<title>Johan Proust — Executive Dossier</title>"],
      ["<title>Johan Proust — Dossier de Compétences</title>", "<title>Johan Proust — Executive Dossier</title>"],
      ["<h2>Profil</h2>", "<h2>Profile</h2>"],
      ["<h2>Résultats clés</h2>", "<h2>Key Results</h2>"],
      ["<h2>Parcours détaillé</h2>", "<h2>Detailed Track Record</h2>"],
      ["Projets personnels IA / data", "Personal AI / Data Projects"],
      ["<h2>Compétences par domaine</h2>", "<h2>Skills by Domain</h2>"],
      ["<h2>Formation & Langues</h2>", "<h2>Education & Languages</h2>"],
      [">Dossier de compétences<", ">Executive Dossier<"],
    ],
  },
  lettre: {
    en: [
      ['<html lang="fr">', '<html lang="en">'],
      ["<title>Johan Proust — Lettre de motivation</title>", "<title>Johan Proust — Cover Letter</title>"],
    ],
  },
  pitch: {
    en: [
      ['<html lang="fr">', '<html lang="en">'],
      ["<h2>Pitch 30 secondes</h2>", "<h2>30-Second Pitch</h2>"],
      ["<h2>3 preuves</h2>", "<h2>3 Proof Points</h2>"],
      ["<h2>Ce que je résous</h2>", "<h2>What I Solve</h2>"],
      ["<h2>Ce que je cherche</h2>", "<h2>What I'm Looking For</h2>"],
    ],
  },
};

export function applyI18n(html, key, curLang) {
  if (curLang === "fr") return html;
  const pairs = TEMPLATE_I18N[key]?.[curLang] || [];
  let out = html;
  for (const [from, to] of pairs) out = out.split(from).join(to);
  return out;
}

// --- Boundary & validation --------------------------------------------------
export function resolveOfferPath(offerArg, rootDir = ROOT) {
  if (!offerArg || typeof offerArg !== "string") {
    throw new Error("--offer requires a non-empty path");
  }
  const appLink = join(rootDir, "application");
  if (!existsSync(appLink)) {
    throw new Error(`Private application symlink not found at ${appLink}`);
  }
  const linkStat = lstatSync(appLink);
  if (!linkStat.isSymbolicLink()) {
    throw new Error(`Expected ${appLink} to be a symbolic link to career-applications`);
  }
  const allowedRoot = realpathSync(appLink);
  const candidate = isAbsolute(offerArg) ? resolve(offerArg) : resolve(rootDir, offerArg);
  if (!existsSync(candidate)) {
    throw new Error(`Offer file not found: ${candidate}`);
  }
  const resolvedOffer = realpathSync(candidate);
  const normRoot = process.platform === "win32" ? allowedRoot.toLowerCase() : allowedRoot;
  const normOffer = process.platform === "win32" ? resolvedOffer.toLowerCase() : resolvedOffer;
  const rel = relative(normRoot, normOffer);
  if (!rel || rel.startsWith("..") || isAbsolute(rel)) {
    throw new Error(
      `Security boundary violation: --offer must resolve inside ${allowedRoot} (got ${resolvedOffer})`
    );
  }
  return resolvedOffer;
}

export function validateOfferOverrides(offerProfile) {
  if (!offerProfile || typeof offerProfile !== "object") return;
  const overrides = offerProfile.experienceOverrides;
  if (!overrides || typeof overrides !== "object") return;
  for (const [expId, fields] of Object.entries(overrides)) {
    if (!fields || typeof fields !== "object") continue;
    for (const key of Object.keys(fields)) {
      if (FORBIDDEN_EXPERIENCE_OVERRIDE_KEYS.has(key)) {
        throw new Error(
          `Forbidden experienceOverride key "${key}" on "${expId}": factual fields (period, startDate, endDate, company, kind) are immutable.`
        );
      }
    }
  }
}

export function shouldIncludePhoto({ variant, lang, offerMeta = {}, offerProfile = {} }) {
  if (variant === "ats") return false;
  if (typeof offerMeta.include_photo === "boolean") return offerMeta.include_photo;
  if (typeof offerProfile.includePhoto === "boolean") return offerProfile.includePhoto;
  if (lang === "en") return false;
  const country = String(offerMeta.country || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
  const noPhotoCountries = new Set([
    "us",
    "usa",
    "united states",
    "uk",
    "gb",
    "united kingdom",
    "canada",
    "ca",
    "ireland",
    "australia",
    "new zealand",
  ]);
  if (noPhotoCountries.has(country)) return false;
  const company = String(offerMeta.company || "").toLowerCase();
  if (/\b(spacex|xai)\b/.test(company)) return false;
  return true;
}

// --- Parsing & text helpers -------------------------------------------------
export function parseFrontmatter(text) {
  const meta = {};
  const match = String(text || "").match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (match) {
    const lines = match[1].split(/\r?\n/);
    for (const line of lines) {
      const idx = line.indexOf(":");
      if (idx > 0) {
        const k = line.slice(0, idx).trim();
        const rawVal = line.slice(idx + 1).trim().replace(/^['"]|['"]$/g, "");
        if (rawVal === "true") meta[k] = true;
        else if (rawVal === "false") meta[k] = false;
        else meta[k] = rawVal;
      }
    }
  }
  return meta;
}

export function parseSection(text, title) {
  if (!text || !title) return "";
  const escaped = title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const lines = String(text).split(/\r?\n/);
  const headingRx = new RegExp(`^(#{2,3})\\s+${escaped}\\s*$`, "i");
  let startIdx = -1;
  let level = 0;
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(headingRx);
    if (m) {
      startIdx = i + 1;
      level = m[1].length;
      break;
    }
  }
  if (startIdx === -1) return "";
  const stopRx = level === 2 ? /^##(?!#)\s+/ : /^#{2,3}\s+/;
  const captured = [];
  for (let i = startIdx; i < lines.length; i++) {
    if (stopRx.test(lines[i])) break;
    captured.push(lines[i]);
  }
  return captured.join("\n").trim();
}

export function stripOfferAnalysisSections(raw) {
  if (!raw) return "";
  const strippedHeadings = new Set([
    "fit analysis",
    "gaps",
    "letter / pitch angle",
    "angle lettre / pitch",
    "positioning angle",
    "angle de positionnement",
    "cover letter",
    "lettre de motivation",
    "referents",
    "référents",
    "references",
  ]);
  const lines = String(raw).split(/\r?\n/);
  const out = [];
  const atsKeywords = [];
  let skipping = false;
  let capturingAts = false;

  for (const line of lines) {
    const h2 = line.match(/^##(?!#)\s+(.+?)\s*$/);
    if (h2) {
      const titleNorm = h2[1].trim().toLowerCase();
      skipping = strippedHeadings.has(titleNorm);
      capturingAts = false;
      if (!skipping) out.push(line);
      continue;
    }
    const h3 = line.match(/^###(?!#)\s+(.+?)\s*$/);
    if (h3 && skipping) {
      const subNorm = h3[1].trim().toLowerCase();
      capturingAts = subNorm === "ats keywords" || subNorm === "mots-clés ats" || subNorm === "mots-cles ats";
      if (capturingAts) atsKeywords.push(line);
      continue;
    }
    if (skipping) {
      if (capturingAts) atsKeywords.push(line);
      continue;
    }
    out.push(line);
  }

  return [...out, ...atsKeywords].join("\n");
}

export function parseReferents(raw) {
  if (!raw) return [];
  const sec = parseSection(raw, "Référents") || parseSection(raw, "References");
  if (!sec) return [];
  return sec
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(l => /^[-*]\s+/.test(l))
    .map(l => l.replace(/^[-*]\s+/, "").split("|").map(s => s.trim()))
    .filter(p => p[0])
    .map(p => {
      const roleCompany = p[1] || "";
      const legacy = /·/.test(roleCompany);
      const [legacyRole, legacyCompany] = roleCompany.split("·").map(s => s.trim());
      return {
        name: p[0] || "",
        role: legacy ? legacyRole : roleCompany,
        company: legacy ? legacyCompany || "" : p[2] || "",
        contact: legacy ? p[3] || "" : p[3] || "",
      };
    });
}

export function normalizeForScore(text) {
  return String(text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[€$]/g, " ")
    .replace(/&/g, " et ");
}

export function hasWholeTerm(haystack, term) {
  const normTerm = normalizeForScore(term).trim();
  if (!normTerm) return false;
  const escaped = normTerm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const rx = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`);
  return rx.test(haystack);
}

export function tokenizeForScore(text) {
  const stop = new Set([
    "avec", "pour", "dans", "des", "les", "une", "aux", "sur", "par", "est", "sont",
    "plus", "moins", "entre", "chez", "dont", "leur", "leurs", "vous", "nous", "votre",
    "the", "and", "for", "with", "from", "that", "this", "are", "will", "your",
    "chef", "projet", "project", "manager", "management", "responsable", "mission",
    "role", "poste", "experience", "profil", "equipe", "equipes",
  ]);
  return new Set(
    normalizeForScore(text)
      .split(/[^a-z0-9]+/)
      .filter(token => token.length > 3 && !stop.has(token))
  );
}

export function slugifyTitle(title) {
  const stop = new Set(["de", "du", "des", "le", "la", "les", "et", "en", "à", "au", "aux", "un", "une", "the", "of", "and", "for"]);
  return (
    String(title || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/\([^)]*\)/g, " ")
      .split(/[^a-zA-Z0-9]+/)
      .filter(Boolean)
      .filter(w => !stop.has(w.toLowerCase()))
      .map(w => w[0].toUpperCase() + w.slice(1))
      .join("") || "Candidature"
  );
}

export function normalizeOfferTitle(title) {
  return cleanGeneratedText(title)
    .replace(/\s*\([^)]*\)\s*/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function cleanGeneratedText(text) {
  return String(text || "")
    .replace(/\r/g, "")
    .replace(/\n?---+\n?/g, " ")
    .replace(/\s+--+\s+/g, ", ")
    .replace(/\s+—\s+/g, ", ")
    .replace(/\s+/g, " ")
    .trim();
}

export function cvText(text) {
  return cleanGeneratedText(text)
    .replace(/[–—]/g, "-")
    .replace(/→/g, "->")
    .replace(/\s+\/\s+/g, " / ");
}

function cleanTerminalPunctuation(text) {
  return cleanGeneratedText(text).replace(/[.]+$/, "");
}

function splitCsvList(val) {
  if (!val) return null;
  if (Array.isArray(val)) return val.map(s => String(s).trim()).filter(Boolean);
  const arr = String(val)
    .split(",")
    .map(s => s.trim())
    .filter(Boolean);
  return arr.length ? arr : null;
}

// --- Offer profile builder (no private hardcoded company overrides) ---------
export function buildOfferProfile(raw, meta = {}, _curLang = "fr", siblingProfile = null) {
  if (!raw && !siblingProfile) return {};
  const sibling = siblingProfile && typeof siblingProfile === "object" ? siblingProfile : {};
  validateOfferOverrides(sibling);

  const title = meta.cv_title || sibling.title || normalizeOfferTitle(meta.title || "");
  const experienceIds = splitCsvList(meta.experience_ids) || sibling.experienceIds || null;
  const passionProjectIds = splitCsvList(meta.passion_project_ids) || sibling.passionProjectIds || null;
  const preferredSkills = splitCsvList(meta.cv_skills) || sibling.skills || null;

  const profile = {
    ...sibling,
    title,
    fileSlug: sibling.fileSlug || slugifyTitle(title),
    ...(meta.cv_summary ? { summary: meta.cv_summary } : {}),
    ...(meta.cv_brand ? { brand: meta.cv_brand } : {}),
    ...(meta.cv_skill_first ? { skillFirst: meta.cv_skill_first } : {}),
    ...(meta.cv_location ? { location: meta.cv_location } : {}),
    ...(meta.relocation_note ? { relocationNote: meta.relocation_note } : {}),
    ...(typeof meta.include_photo === "boolean" ? { includePhoto: meta.include_photo } : {}),
    ...(meta.paper ? { paper: meta.paper } : {}),
    ...(experienceIds ? { experienceIds } : {}),
    ...(passionProjectIds ? { passionProjectIds } : {}),
    ...(preferredSkills ? { preferredSkills } : {}),
  };

  validateOfferOverrides(profile);
  return profile;
}

// --- Experience chronology & selection --------------------------------------
export function sortExperiencesChronologically(exps) {
  return [...exps].sort((a, b) => {
    const startCmp = String(b.startDate || "").localeCompare(String(a.startDate || ""));
    if (startCmp !== 0) return startCmp;
    const endA = a.endDate || "9999-12";
    const endB = b.endDate || "9999-12";
    return String(endB).localeCompare(String(endA));
  });
}

export function langField(field, curLang = "fr") {
  if (!field) return "";
  if (typeof field === "string") return field;
  return field[curLang] || field.fr || "";
}

export function experienceText(exp, curLang = "fr") {
  return [
    langField(exp.role, curLang),
    langField(exp.company, curLang),
    langField(exp.context, curLang),
    ...((exp.bullets && (exp.bullets[curLang] || exp.bullets.fr)) || []),
    ...((exp.stack && (exp.stack[curLang] || exp.stack.fr)) || []),
  ].join(" ");
}

export function passionProjectText(project, curLang = "fr") {
  if (curLang === "en") {
    return [
      project.name,
      project.descriptionEn || project.descriptionFr,
      project.valueSignal,
      ...(project.tags || []),
    ].join(" ");
  }
  return [
    project.labelFr || project.name,
    project.descriptionFr || project.descriptionEn,
    ...(project.tags || []),
  ].join(" ");
}

export function scoreItem(item, normalizedOffer, offerTokens, options) {
  const curLang = options.lang || "fr";
  const selection = options.getSelection(item);
  const rawStack = item.stack || item.tags || [];
  const stack = Array.isArray(rawStack) ? rawStack : rawStack[curLang] || rawStack.fr || [];
  const text = normalizeForScore([
    options.getText(item, curLang),
    ...(selection.themes || []),
    ...(selection.keywords || []),
    ...stack,
  ].join(" "));
  const itemTokens = tokenizeForScore(text);

  const proof =
    (selection.proofWeight || 0) * 4 +
    (selection.scopeWeight || 0) * 3 +
    Math.min(selection.durationMonths || 0, 24) * 0.35 +
    (selection.recency || 0) * 2 +
    (selection.proofType === "flagship" ? 12 : 0) +
    (selection.proofType === "solid" ? 6 : 0);

  let relevance = 0;
  for (const keyword of selection.keywords || []) {
    if (hasWholeTerm(normalizedOffer, keyword)) relevance += 18;
  }
  for (const theme of selection.themes || []) {
    if (hasWholeTerm(normalizedOffer, theme)) relevance += 12;
  }
  for (const stackItem of stack) {
    if (hasWholeTerm(normalizedOffer, stackItem)) relevance += 10;
  }
  for (const token of itemTokens) {
    if (offerTokens.has(token)) relevance += 2;
  }

  return {
    item,
    proof,
    relevance,
    score: relevance * 4 + proof,
    preferred: false,
  };
}

export function scoreAndSelect(items, offer, options) {
  const normalizedOffer = normalizeForScore(offer);
  const offerTokens = tokenizeForScore(normalizedOffer);
  const preferredRank = new Map((options.preferredIds || []).map((id, i) => [id, i]));
  const preferredSet = new Set(options.preferredIds || []);
  const hasPreference = preferredSet.size > 0;
  const scored = items.map(item => {
    const result = scoreItem(item, normalizedOffer, offerTokens, options);
    if (hasPreference && preferredSet.has(item.id)) {
      result.score += 45 - (preferredRank.get(item.id) || 0) * 4;
      result.preferred = true;
    }
    return result;
  });

  if (process.env.CV_DEBUG_SELECTION) {
    console.log(`\n[selection:${options.debugLabel || "selection"}]`);
    for (const r of [...scored].sort((a, b) => b.score - a.score)) {
      console.log(`${r.item.id} | score=${r.score.toFixed(1)} | rel=${r.relevance.toFixed(1)} | proof=${r.proof.toFixed(1)}`);
    }
  }

  const relevant = scored.filter(result => result.relevance > 0 || result.preferred);
  const pool = relevant.length >= options.limit ? relevant : scored;
  return pool
    .sort((a, b) => b.score - a.score)
    .slice(0, options.limit)
    .map(result => result.item);
}

export function selectExperiences({ exps, offerScoringText = "", offerProfile = {}, isTailored = false, curLang = "fr" }) {
  const explicitIds = offerProfile.experienceIds || null;
  const explicitSet = explicitIds ? new Set(explicitIds) : null;
  const eligible = exps.filter(x => x.kind !== "training" || (explicitSet && explicitSet.has(x.id)));
  const chronological = sortExperiencesChronologically(eligible);

  if (!isTailored) {
    return { detailed: chronological, earlier: [] };
  }

  let detailed;
  if (explicitSet) {
    detailed = chronological.filter(x => explicitSet.has(x.id));
  } else {
    const selected = scoreAndSelect(chronological, offerScoringText, {
      limit: 5,
      lang: curLang,
      getText: experienceText,
      getSelection: item => item.selection || {},
      debugLabel: "experiences",
    });
    detailed = sortExperiencesChronologically(selected);
  }

  const detailedIds = new Set(detailed.map(x => x.id));
  const earlier = chronological.filter(x => !detailedIds.has(x.id));
  return { detailed, earlier };
}

export function pickExperience(exp, curLang) {
  return {
    id: exp.id,
    role: exp.role[curLang] || exp.role.fr,
    company: exp.company[curLang] || exp.company.fr,
    period: exp.period[curLang] || exp.period.fr,
    location: exp.location[curLang] || exp.location.fr,
    context: (exp.context && (exp.context[curLang] || exp.context.fr)) || "",
    bullets: exp.bullets[curLang] || exp.bullets.fr,
    stack: (exp.stack && (exp.stack[curLang] || exp.stack.fr)) || [],
    selection: exp.selection || {},
  };
}

// --- Skills ranking ---------------------------------------------------------
export function parseSkills(
  skillsLib,
  curLang,
  offerScoringText = "",
  limitPerGroup = null,
  preferredSkillList = null
) {
  const normOffer = normalizeForScore(offerScoringText);
  const preferredSet = new Set((preferredSkillList || []).map(s => normalizeForScore(s)));

  const groups = skillsLib.groups.map(g => {
    const ranked = g.skills.map((s, idx) => {
      const name = s.skill[curLang] || s.skill.fr;
      let score = 0;
      if (preferredSet.size && preferredSet.has(normalizeForScore(name))) score += 50;
      if (normOffer) {
        if (hasWholeTerm(normOffer, name)) score += 20;
        const proof = s.proof?.[curLang] || s.proof?.fr || "";
        if (proof && hasWholeTerm(normOffer, proof)) score += 4;
        for (const tag of s.tags || []) {
          if (hasWholeTerm(normOffer, tag)) score += 10;
        }
        if (s.missions && hasWholeTerm(normOffer, s.missions)) score += 3;
      }
      return { name, score, idx };
    });

    ranked.sort((a, b) => b.score - a.score || a.idx - b.idx);
    const sliced = limitPerGroup ? ranked.slice(0, limitPerGroup) : ranked;
    return [g.group[curLang] || g.group.fr, sliced.map(r => r.name)];
  });

  const flat = skillsLib.groups.flatMap(g => g.skills.map(s => s.skill[curLang] || s.skill.fr));
  return { groups, flat };
}

// --- Metrics reconciliation -------------------------------------------------
export function selectHeadlineMetrics({ profile, detailedExpIds, offerProfile = {}, curLang = "fr" }) {
  if (offerProfile.metrics) return offerProfile.metrics;
  const raw = profile.headlineMetrics || [];
  const filtered = detailedExpIds
    ? raw.filter(m => !m.experienceId || detailedExpIds.has(m.experienceId))
    : raw;
  const expRank = detailedExpIds ? new Map([...detailedExpIds].map((id, i) => [id, i])) : null;
  const ordered = expRank
    ? [...filtered].sort((a, b) => (expRank.get(a.experienceId) ?? 99) - (expRank.get(b.experienceId) ?? 99))
    : filtered;
  return ordered.slice(0, 4).map(x =>
    curLang === "en"
      ? [x.valueEn || x.value, x.labelEn || x.label, x.contextEn || x.context]
      : [x.value, x.label, x.context]
  );
}

// --- Passion projects -------------------------------------------------------
export function formatPassionProject(project, curLang = "fr") {
  const label = curLang === "en" ? project.name || project.labelFr : project.labelFr || project.name;
  const desc = curLang === "en" ? project.descriptionEn || project.descriptionFr : project.descriptionFr || project.descriptionEn;
  return {
    name: cvText(label),
    proof: cvText(desc),
    signal: cvText(project.valueSignal || ""),
    tags: (project.tags || []).slice(0, 4).map(cvText),
  };
}

export function selectPassionProjects({ offerScoringText, projects, offerProfile, offerMeta, variant, isTailored, curLang }) {
  if (offerProfile.passionProjects) return offerProfile.passionProjects.slice(0, 3);
  if (!projects?.length) return [];

  if (!isTailored) {
    const genericIds = ["career-intelligence-system", "borginvestor-trading-algo"];
    const rank = new Map(genericIds.map((id, i) => [id, i]));
    return projects
      .filter(p => rank.has(p.id))
      .sort((a, b) => rank.get(a.id) - rank.get(b.id))
      .slice(0, 3)
      .map(p => formatPassionProject(p, curLang));
  }

  const preferredIds =
    (variant === "ats" && offerProfile.atsPassionProjectIds) ||
    offerProfile.passionProjectIds ||
    splitCsvList(offerMeta.passion_project_ids);

  if (offerMeta.passion_projects === false) return [];
  if (isForeignOffer(offerMeta.country) && offerMeta.passion_projects !== true && !preferredIds) {
    return [];
  }

  if (preferredIds) {
    const rank = new Map(preferredIds.map((id, i) => [id, i]));
    return projects
      .filter(p => rank.has(p.id))
      .sort((a, b) => rank.get(a.id) - rank.get(b.id))
      .slice(0, 3)
      .map(p => formatPassionProject(p, curLang));
  }

  return scoreAndSelect(projects, offerScoringText, {
    limit: 3,
    lang: curLang,
    getText: passionProjectText,
    getSelection: item => item.selection || {},
    debugLabel: "passion-projects",
  }).map(p => formatPassionProject(p, curLang));
}

// --- Letter & Pitch ---------------------------------------------------------
function splitSentences(text) {
  return cleanGeneratedText(text)
    .replace(/^['"«]\s*|\s*['"»]$/g, "")
    .split(/(?<=[.!?])\s+/)
    .filter(Boolean);
}

function sentenceSimilarity(a, b) {
  const words = s =>
    new Set(
      s
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .match(/[a-z0-9]{4,}/g) || []
    );
  const left = words(a);
  const right = words(b);
  const overlap = [...left].filter(x => right.has(x)).length;
  return overlap / Math.max(1, Math.min(left.size, right.size));
}

export function composeLetter(hook, fit, value) {
  const picked = [];
  for (const source of [hook, fit, value]) {
    const sentences = splitSentences(source);
    const chosen = sentences.find(x => !picked.some(y => sentenceSimilarity(x, y) >= 0.35)) || sentences[0];
    if (chosen && !picked.includes(chosen)) picked.push(chosen);
  }
  return picked;
}

export function buildPitchSeek(meta, curLang) {
  const title = normalizeOfferTitle(meta.title || (curLang === "en" ? "senior role" : "role senior"));
  const salary = cleanGeneratedText(meta.salary_expectation || "");
  const country = String(meta.country || "").toLowerCase();
  const contract = cleanGeneratedText(meta.contract || "");
  if (country === "switzerland") {
    return curLang === "en"
      ? [
          `A senior ${title} mandate with clear ownership and scope.`,
          salary
            ? `A Swiss package aligned with the stated scope: ${salary}, with bonus, pension and relocation terms assessed separately.`
            : "A Swiss package aligned with senior market conventions, with bonus, pension and relocation terms assessed separately.",
          "A French-English environment where measurable delivery matters.",
        ]
      : [
          `Un mandat senior de ${title}, avec un périmètre et une responsabilité clairs.`,
          salary
            ? `Un package suisse aligné avec le périmètre annoncé : ${salary}, bonus, LPP et relocation évalués séparément.`
            : "Un package suisse aligné avec les conventions senior du marché, bonus, LPP et relocation évalués séparément.",
          "Un environnement français-anglais où la valeur se mesure dans l'exécution.",
        ];
  }
  if (/retainer/i.test(contract)) {
    const band = (meta.title || "").match(/\(([^)]*(?:ICS|LICA)[^)]*)\)/i)?.[1] || "UNOPS contract";
    return [
      `A ${title} mandate with clear delivery ownership.`,
      `A retainer structure and compensation aligned with the advertised ${band} level, workload and responsibility.`,
      "An international environment where reliable data improves delivery.",
    ];
  }
  return [];
}

// --- Compile CV_DATA --------------------------------------------------------
export function compileCvData({
  profile,
  experienceLib,
  skillsLib,
  offerScoringText = "",
  offerProfile = {},
  offerMeta = {},
  referents = [],
  variant = "ats",
  lang = "fr",
  paper = "a4",
  isTailored = false,
}) {
  const L = STRINGS[lang];
  const { detailed, earlier } = selectExperiences({
    exps: experienceLib,
    offerScoringText,
    offerProfile,
    isTailored,
    curLang: lang,
  });

  const detailedExpIds = new Set(detailed.map(x => x.id));
  const filteredExp = detailed.map(x => {
    const picked = pickExperience(x, lang);
    const override = offerProfile.experienceOverrides?.[x.id] || {};
    return [
      cvText(override.role || picked.role),
      cvText(picked.company),
      cvText(picked.period),
      cvText(override.location || picked.location),
      (override.bullets || picked.bullets).map(cvText),
      cvText(override.context || picked.context || ""),
      (override.stack || picked.stack || []).map(cvText),
    ];
  });

  const earlierExperience = earlier.map(x => {
    const picked = pickExperience(x, lang);
    return [cvText(picked.role), cvText(picked.company), cvText(picked.period), cvText(picked.location)];
  });

  const limitPerGroup = isTailored || variant === "ats" ? 5 : null;
  const skills = parseSkills(skillsLib, lang, offerScoringText, limitPerGroup, offerProfile.preferredSkills);

  const includePhoto = shouldIncludePhoto({ variant, lang, offerMeta, offerProfile });
  const fullName = lang === "en" ? profile.identity.fullNameEn || profile.identity.fullName : profile.identity.fullName;
  const phoneDisplay = lang === "en" || isForeignOffer(offerMeta.country)
    ? profile.contact.phoneE164
    : profile.contact.phone;
  const phoneHref = `tel:${profile.contact.phoneE164.replace(/\s+/g, "")}`;
  const locationDisplay = offerProfile.location || offerMeta.cv_location || profile.identity.location;
  const relocationDisplay =
    offerProfile.relocationNote ||
    offerMeta.relocation_note ||
    (lang === "en" ? profile.identity.relocationStanceEn : profile.identity.relocationStance);

  const titleAts = lang === "en" ? profile.identity.titleAtsEn || profile.identity.titleAts : profile.identity.titleAts;
  const brandValue =
    offerProfile.brand ||
    (lang === "en" ? profile.positioning.valuePropositionEn : profile.positioning.valueProposition);
  const taglineValue =
    offerProfile.tagline || (lang === "en" ? profile.positioning.taglineEn : profile.positioning.tagline);
  const summaryValue = offerProfile.summary || (lang === "en" ? profile.summary.en : profile.summary.fr);
  const metricsValue = selectHeadlineMetrics({
    profile,
    detailedExpIds,
    offerProfile,
    curLang: lang,
  });
  const offerPitchSeek = buildPitchSeek(offerMeta, lang);

  return {
    lang,
    paper,
    name: cvText(fullName),
    photo: includePhoto ? "johan-proust.webp" : null,
    first: fullName.split(" ")[0],
    last: fullName.split(" ").slice(1).join(" "),
    monogram: fullName
      .split(" ")
      .map(x => x[0])
      .join(""),
    title: cvText(offerProfile.title || titleAts.join(" · ")),
    brand: cvText(brandValue),
    tagline: cvText(taglineValue),
    contact: [
      [L.contactLabels.location, locationDisplay, null],
      [L.contactLabels.phone, phoneDisplay, phoneHref],
      [L.contactLabels.email, profile.contact.email, `mailto:${profile.contact.email}`],
      [L.contactLabels.linkedin, "linkedin.com/in/johan-proust", profile.contact.linkedin],
      [L.contactLabels.portfolio, "bobcat88.github.io", profile.contact.portfolio],
      ...(isForeignOffer(offerMeta.country)
        ? [[L.contactLabels.citizenship, lang === "en" ? "EU Citizen" : "Citoyen UE", null]]
        : []),
      ...(isForeignOffer(offerMeta.country) || offerMeta.relocation_note || offerProfile.relocationNote
        ? [[L.contactLabels.relocation, relocationDisplay, null]]
        : []),
    ],
    summary: cleanGeneratedText(summaryValue),
    metrics: metricsValue.map(([value, label, context]) => [
      cleanGeneratedText(value),
      cleanGeneratedText(label),
      cleanGeneratedText(context),
    ]),
    referents,
    experience: filteredExp,
    earlierExperience,
    passionProjects: selectPassionProjects({
      offerScoringText,
      projects: profile.passionProjects || [],
      offerProfile,
      offerMeta,
      variant,
      isTailored,
      curLang: lang,
    }),
    skillGroups: (offerProfile.skillGroups || skills.groups)
      .slice()
      .sort(
        (a, b) =>
          Number(!a[0].toLowerCase().startsWith(String(offerProfile.skillFirst || "").toLowerCase())) -
          Number(!b[0].toLowerCase().startsWith(String(offerProfile.skillFirst || "").toLowerCase()))
      )
      .map(([group, items]) => [cvText(group), items.map(cvText)]),
    skillsFlat: skills.flat.map(cvText),
    education: (isForeignOffer(offerMeta.country) ? profile.education.slice(0, 3) : profile.education).map(x =>
      lang === "en"
        ? [x.year, cvText(x.titleEn || x.title), cvText(x.schoolEn ?? x.school)]
        : [x.year, cvText(x.title), cvText(x.school)]
    ),
    certifications: (profile.certifications || []).map(x =>
      lang === "en"
        ? [x.year, cvText(x.titleEn || x.title), cvText(x.issuerEn ?? x.issuer)]
        : [x.year, cvText(x.title), cvText(x.issuer)]
    ),
    languages: profile.languages
      .map(x =>
        lang === "en"
          ? [cvText(x.nameEn || x.name), cvText(x.levelEn || x.level)]
          : [cvText(x.name), cvText(x.level)]
      )
      .sort((a, b) => {
        const key = lang === "en" ? "english" : "fran";
        return Number(!a[0].toLowerCase().startsWith(key)) - Number(!b[0].toLowerCase().startsWith(key));
      }),
    facts: [
      [`${profile.summary.experienceYears} ${L.yearsSuffix}`, L.factsExperience],
      [`${profile.summary.internationalYears} ${L.yearsSuffix}`, L.factsAsiaExpat],
      ["FR · EN", L.factsBilingual],
      [lang === "en" ? "> EUR 1B" : "> 1 Md€", L.factsManaged],
    ],
    pitch: {
      p30: offerProfile.pitch?.p30 || profile.pitch.p30[lang],
      solve: offerProfile.pitch?.solve || profile.pitch.solve[lang],
      seek: offerProfile.pitch?.seek || (offerPitchSeek.length ? offerPitchSeek : profile.pitch.seek[lang]),
    },
    salaryExpectation:
      offerMeta.salary_requested === true ? cleanGeneratedText(offerMeta.salary_expectation) : null,
    ui: L,
  };
}

// --- CLI & Rendering --------------------------------------------------------
export function parseArgs(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith("--")) {
      throw new Error(`Unexpected positional argument: ${arg}`);
    }
    const k = arg.slice(2);
    if (!KNOWN_CLI_FLAGS.has(k)) {
      throw new Error(`Unknown flag: --${k}. Run with --help for usage.`);
    }
    const next = argv[i + 1];
    const v = next && !next.startsWith("--") ? argv[++i] : true;
    o[k] = v;
  }
  return o;
}

export function filenameDate(raw) {
  const m = String(raw || "").match(/(\d{4})-(\d{2})-(\d{2})/);
  const d = m ? new Date(`${m[1]}-${m[2]}-${m[3]}T00:00:00`) : new Date();
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yy = String(d.getFullYear()).slice(-2);
  return `${dd}.${mm}.${yy}`;
}

function deterministicDate(raw) {
  const m = String(raw || "").match(/(\d{4}-\d{2}-\d{2})/);
  return m ? new Date(`${m[1]}T12:00:00Z`) : new Date();
}

function readRoot(p) {
  return readFileSync(join(ROOT, p), "utf8");
}

function renderCvHtml({ variant, lang, isTailored }) {
  const tplFile =
    variant === "premium"
      ? isTailored
        ? "factory/designs/cv-b.html"
        : "factory/designs/cv-a.html"
      : `factory/designs/cv-${variant}.html`;
  let htmlContent = readRoot(tplFile);
  if (variant === "premium" && !isTailored) {
    htmlContent = htmlContent.replace(
      "<title>Johan Proust — CV (A · Header Band)</title>",
      "<title>Johan Proust — Dossier de Compétences</title>"
    );
  }
  htmlContent = htmlContent.replace(/<a href="gallery2\.html"[^>]*>[\s\S]*?<\/a>/, "");
  if (variant === "ats" && isTailored) {
    htmlContent = htmlContent.replace(
      "</style>",
      ".page{font-size:9.0pt;line-height:1.30} h2{margin:6pt 0 3pt} .exp{margin-bottom:4.5pt} .exp li{font-size:8.8pt;line-height:1.30} ul.clean li{font-size:8.9pt;line-height:1.30} .kv{font-size:8.9pt}\n</style>"
    );
  }
  const i18nKey = variant === "premium" ? (isTailored ? "premium" : "dossier") : "ats";
  const rendered = applyI18n(htmlContent, i18nKey, lang);
  return rendered.replaceAll("data.js", isTailored ? `data-${variant}.js` : "data.js");
}

function renderLetterHtml({ tpl, meta, offerProfile, paragraphs, profile, dateStr, hasDirectLetter, dataFileName, lang }) {
  const L = STRINGS[lang];
  const availability = lang === "en" ? profile.availabilityOfferEn : profile.availabilityOfferFr;
  const availabilitySentence = /permanent/i.test(meta.contract || "")
    ? ""
    : `${L.letter.availabilityPrefix} ${availability}.`;
  const recipientBlock = meta.recipient
    ? `<div class="recipient"><b id="recip">${meta.recipient}</b><br><span id="company">${cleanTerminalPunctuation(meta.company || L.letter.company)}</span></div>`
    : "";
  const closingParagraph = hasDirectLetter
    ? ""
    : `<p>${L.letter.wouldLike} ${cleanTerminalPunctuation(meta.company || L.letter.company)}. ${availabilitySentence}</p>`;

  let out = applyI18n(tpl, "lettre", lang)
    .replaceAll("../designs/base.css", "base.css")
    .replaceAll("../designs/data.js", dataFileName)
    .replace("{{RECIPIENT_BLOCK}}", recipientBlock)
    .replaceAll("{{OFFER_TITLE}}", offerProfile.title || meta.title || L.letter.title)
    .replaceAll("{{DATE}}", dateStr)
    .replaceAll("{{PLACE_DATE}}", lang === "en" ? dateStr : `Brest, le ${dateStr}`)
    .replaceAll("{{GREETING}}", L.letter.greeting)
    .replaceAll("{{CLOSING}}", L.letter.closing)
    .replaceAll("{{SUBJECT_PREFIX}}", L.letter.subject)
    .replaceAll("{{LETTER_BODY}}", paragraphs.map(p => `<p>${p}</p>`).join(""))
    .replaceAll("{{LETTER_CLOSING}}", closingParagraph);

  if (hasDirectLetter) {
    out = out.replace(/<p>\s*\{\{REGARDS\}\}\s*<\/p>/g, "").replaceAll("{{REGARDS}}", "");
  } else {
    out = out.replaceAll("{{REGARDS}}", L.letter.regards);
  }
  return out.replace(/^[ \t]+$/gm, "");
}

// --- Playwright PDF + QA Gate -----------------------------------------------
let sharedBrowser = null;
async function getBrowser() {
  if (!sharedBrowser) {
    const { chromium } = await import("playwright");
    sharedBrowser = await chromium.launch();
  }
  return sharedBrowser;
}
async function closeBrowser() {
  if (sharedBrowser) {
    await sharedBrowser.close();
    sharedBrowser = null;
  }
}

export function verifyPdfQa({ pdfPath, docType, isGenericDossier = false, expectedName = "", offerMeta = {}, overflow = false }) {
  if (!existsSync(pdfPath)) {
    throw new Error(`QA Gate failed: PDF not found at ${pdfPath}`);
  }
  const size = statSync(pdfPath).size;
  if (size > 1024 * 1024) {
    throw new Error(`QA Gate failed: PDF ${pdfPath} exceeds 1 MB (${size} bytes)`);
  }
  if (overflow) {
    throw new Error(`QA Gate failed: horizontal overflow detected in ${pdfPath}`);
  }

  let pageCount = 1;
  try {
    const info = execFileSync("pdfinfo", [pdfPath], { encoding: "utf8" });
    const m = info.match(/Pages:\s+(\d+)/);
    if (m) pageCount = Number(m[1]);
  } catch (e) {
    throw new Error(`QA Gate failed: pdfinfo error on ${pdfPath}: ${e.message}`);
  }

  const maxPages =
    docType === "lm" || docType === "pitch"
      ? 1
      : docType === "ats"
      ? Number(offerMeta.ats_max_pages || 2)
      : isGenericDossier
      ? 3
      : 2;

  if (pageCount > maxPages) {
    throw new Error(`QA Gate failed: ${pdfPath} has ${pageCount} pages (max ${maxPages} for ${docType})`);
  }

  let rawText = "";
  try {
    rawText = execFileSync("pdftotext", ["-raw", pdfPath, "-"], { encoding: "utf8" });
  } catch (e) {
    throw new Error(`QA Gate failed: pdftotext error on ${pdfPath}: ${e.message}`);
  }
  if (!rawText.trim()) {
    throw new Error(`QA Gate failed: ${pdfPath} has empty extracted text`);
  }
  if (expectedName && (docType === "cv" || docType === "ats")) {
    const lowerRaw = rawText.toLowerCase();
    const nameIdx = lowerRaw.indexOf(expectedName.toLowerCase());
    if (nameIdx === -1) {
      throw new Error(`QA Gate failed: expected name "${expectedName}" missing from ${pdfPath}`);
    }
    const expAnchors = ["professional experience", "expérience professionnelle", "parcours détaillé", "detailed experience"];
    const expIndices = expAnchors.map(a => lowerRaw.indexOf(a)).filter(idx => idx !== -1);
    if (expIndices.length && nameIdx >= Math.min(...expIndices)) {
      throw new Error(`QA Gate failed: reading order inverted in ${pdfPath} (candidate name appears after experience heading)`);
    }
  }
}

async function toPdf(htmlPath, { docType, isGenericDossier, expectedName, offerMeta, paper, runQa }) {
  const browser = await getBrowser();
  const page = await browser.newPage();
  try {
    await page.goto(pathToFileURL(htmlPath).href, { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    await page.emulateMedia({ media: "print" });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2
    );
    const pdfPath = htmlPath.replace(/\.html$/, ".pdf");
    await page.pdf({
      path: pdfPath,
      printBackground: true,
      preferCSSPageSize: true,
      tagged: true,
      ...(paper === "letter" ? { format: "Letter" } : {}),
    });
    console.log("✓ PDF  ->", pdfPath);
    if (runQa) {
      verifyPdfQa({ pdfPath, docType, isGenericDossier, expectedName, offerMeta, overflow });
      console.log("✓ QA   ->", pdfPath);
    }
  } finally {
    await page.close();
  }
}

function printHelp() {
  console.log(`Usage: bun factory/render.js [options]
  --variant <ats|premium>   CV variant (default: ats)
  --offer <path>            Path to offer.md inside application/
  --lang <fr|en>            Override language (default: offer.md lang or fr)
  --paper <a4|letter>       Paper size (default: offer.md paper or a4)
  --only <list>             Comma-separated: cv, ats, lm, pitch, all
  --pdf                     Export PDF via Playwright
  --no-qa                   Skip PDF QA gate
  --help                    Show this help`);
}

async function main() {
  const args = parseArgs(Bun.argv.slice(2));
  if (args.help) {
    printHelp();
    return;
  }

  const profile = JSON.parse(readRoot("library/profile.json"));
  const experienceLib = JSON.parse(readRoot("library/experience.json"));
  const skillsLib = JSON.parse(readRoot("library/skills.json"));

  const isTailored = Boolean(args.offer);
  const resolvedOfferPath = isTailored ? resolveOfferPath(args.offer) : null;
  const offerRaw = resolvedOfferPath ? readFileSync(resolvedOfferPath, "utf8") : "";
  const offerMeta = isTailored ? parseFrontmatter(offerRaw) : {};
  const referents = isTailored ? parseReferents(offerRaw) : [];

  let siblingProfile = null;
  if (resolvedOfferPath) {
    const siblingPath = join(dirname(resolvedOfferPath), "offer-profile.json");
    if (existsSync(siblingPath)) {
      siblingProfile = JSON.parse(readFileSync(siblingPath, "utf8"));
    }
  }

  const lang = normalizeLang(args.lang || offerMeta.lang || "fr");
  const L = STRINGS[lang];
  const paper = String(args.paper || offerMeta.paper || "a4").toLowerCase() === "letter" ? "letter" : "a4";
  const variant = args.variant || "ats";
  const offerScoringText = isTailored ? stripOfferAnalysisSections(offerRaw) : "";
  const offerProfile = buildOfferProfile(offerRaw, offerMeta, lang, siblingProfile);

  const onlySet = args.only
    ? new Set(String(args.only).split(",").map(s => s.trim().toLowerCase()).filter(Boolean))
    : null;
  const wantAll = onlySet?.has("all");

  const renderAts = isTailored
    ? Boolean(wantAll || onlySet?.has("ats") || (!onlySet && variant === "ats"))
    : variant === "ats";
  const renderPremium = isTailored
    ? Boolean(wantAll || onlySet?.has("cv") || (!onlySet && variant === "premium"))
    : variant === "premium";
  const renderLm = isTailored && Boolean(wantAll || onlySet?.has("lm") || (!onlySet && variant === "premium"));
  const renderPitch = isTailored && Boolean(wantAll || onlySet?.has("pitch") || (!onlySet && variant === "premium"));

  const outDir = isTailored
    ? dirname(resolvedOfferPath)
    : join(ROOT, "cv", lang === "en" ? `${variant}-en` : variant);
  if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });

  const fileDateStr = filenameDate(offerMeta.captured || offerMeta.posted);
  const finalName = (type, ext) => `J.PROUST_${offerProfile.fileSlug || "Candidature"}_${type}_${fileDateStr}.${ext}`;

  writeFileSync(join(outDir, "base.css"), readRoot("factory/designs/base.css"));

  const runQa = !args["no-qa"];
  const cvVariantsToRun = [];
  if (renderAts) cvVariantsToRun.push("ats");
  if (renderPremium) cvVariantsToRun.push("premium");

  try {
    let lastDataFileName = isTailored ? `data-${variant}.js` : "data.js";

    for (const v of cvVariantsToRun) {
      const cvData = compileCvData({
        profile,
        experienceLib,
        skillsLib,
        offerScoringText,
        offerProfile,
        offerMeta,
        referents,
        variant: v,
        lang,
        paper,
        isTailored,
      });
      const dataFileName = isTailored ? `data-${v}.js` : "data.js";
      lastDataFileName = dataFileName;
      const dataJs = `window.CV_DATA = ${JSON.stringify(cvData, null, 2)};`;
      writeFileSync(join(outDir, dataFileName), dataJs);
      console.log("✓ Data ->", join(outDir, dataFileName));

      const includePhoto = shouldIncludePhoto({ variant: v, lang, offerMeta, offerProfile });
      const outPhoto = join(outDir, "johan-proust.webp");
      if (includePhoto) {
        const optimizedPhotoSrc = join(ROOT, "factory/assets/johan-proust-384.webp");
        const photoSrc = existsSync(optimizedPhotoSrc) ? optimizedPhotoSrc : join(ROOT, "johan-proust.webp");
        if (existsSync(photoSrc)) copyFileSync(photoSrc, outPhoto);
      } else if (!isTailored && !includePhoto && existsSync(outPhoto)) {
        unlinkSync(outPhoto);
      }

      if (!isTailored && lang === "fr") {
        writeFileSync(join(ROOT, "factory/designs/data.js"), dataJs);
      }

      const html = renderCvHtml({ variant: v, lang, isTailored });
      const htmlPath = isTailored
        ? join(outDir, finalName(v === "premium" ? "CV" : "ATS", "html"))
        : join(outDir, `cv-${v}.html`);
      writeFileSync(htmlPath, html);
      console.log("✓ HTML (CV) ->", htmlPath);

      if (args.pdf) {
        await toPdf(htmlPath, {
          docType: v === "ats" ? "ats" : "cv",
          isGenericDossier: !isTailored && v === "premium",
          expectedName: cvData.name,
          offerMeta,
          paper,
          runQa,
        });
      }
    }

    if (isTailored && cvVariantsToRun.length === 0 && (renderLm || renderPitch)) {
      const cvData = compileCvData({
        profile,
        experienceLib,
        skillsLib,
        offerScoringText,
        offerProfile,
        offerMeta,
        referents,
        variant,
        lang,
        paper,
        isTailored,
      });
      const dataJs = `window.CV_DATA = ${JSON.stringify(cvData, null, 2)};`;
      writeFileSync(join(outDir, lastDataFileName), dataJs);
      console.log("✓ Data ->", join(outDir, lastDataFileName));
    }

    if (isTailored && (renderLm || renderPitch)) {
      const signatureSrc = join(ROOT, "application", "_assets", "johan-signature.png");
      if (existsSync(signatureSrc)) {
        copyFileSync(signatureSrc, join(outDir, "johan-signature.png"));
      }
    }

    if (renderLm) {
      const dateStr = deterministicDate(offerMeta.captured || offerMeta.posted).toLocaleDateString(L.dateLocale, {
        year: "numeric",
        month: "long",
        day: "numeric",
      });
      const hook = offerProfile.letterHook || cleanGeneratedText(parseSection(offerRaw, L.sections.hook)) || L.letter.defaultHook;
      const fit = offerProfile.letterFit || cleanGeneratedText(parseSection(offerRaw, L.sections.fit)) || L.letter.defaultFit;
      const value = offerProfile.letterValue || cleanGeneratedText(parseSection(offerRaw, L.sections.value)) || L.letter.defaultValue;
      const directLetter = parseSection(offerRaw, L.sections.letter);
      const letterParagraphs = directLetter
        ? directLetter
            .split(/\r?\n\s*\r?\n/)
            .map(cleanGeneratedText)
            .filter(p => p && p !== L.letter.greeting)
        : composeLetter(hook, fit, value);

      const lettreHtml = renderLetterHtml({
        tpl: readRoot("factory/templates/lettre.html"),
        meta: offerMeta,
        offerProfile,
        paragraphs: letterParagraphs,
        profile,
        dateStr,
        hasDirectLetter: Boolean(directLetter),
        dataFileName: lastDataFileName,
        lang,
      });
      const lettrePath = join(outDir, finalName("LM", "html"));
      writeFileSync(lettrePath, lettreHtml);
      console.log("✓ HTML (Letter) ->", lettrePath);
      if (args.pdf) {
        await toPdf(lettrePath, { docType: "lm", isGenericDossier: false, expectedName: "", offerMeta, paper, runQa });
      }
    }

    if (renderPitch) {
      const pitchTpl = applyI18n(readRoot("factory/templates/pitch.html"), "pitch", lang);
      const pitchHtml = pitchTpl.replaceAll("../designs/base.css", "base.css").replaceAll("../designs/data.js", lastDataFileName);
      const pitchPath = join(outDir, finalName("PITCH", "html"));
      writeFileSync(pitchPath, pitchHtml);
      console.log("✓ HTML (Pitch) ->", pitchPath);
      if (args.pdf) {
        await toPdf(pitchPath, { docType: "pitch", isGenericDossier: false, expectedName: "", offerMeta, paper, runQa });
      }
    }
  } finally {
    await closeBrowser();
  }
}

if (import.meta.main) {
  main().catch(err => {
    console.error(err?.message || err);
    process.exit(1);
  });
}
