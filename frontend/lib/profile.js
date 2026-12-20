export const PROFILE_SCHEMA_VERSION = 1;
export const SETTINGS_SCHEMA_VERSION = 2;
export const CACHE_VERSION = "2026-12-11-v2";
export const MAX_IMPORT_FILE_BYTES = 200 * 1024; // 200 KB

export const NICHE_OPTIONS = [
  "Software Development",
  "Design & Creative",
  "Marketing & SEO",
  "Sales & Business Development",
  "Consulting & Strategy",
  "Recruiting & Staffing",
  "Freelance / Solopreneur",
  "Agency",
  "E-Commerce & Retail",
  "Finance & Accounting",
  "Real Estate",
  "Healthcare",
  "Other",
];

export const TONE_OPTIONS = ["formal", "friendly", "direct", "casual"];

export const PROFILE_LIMITS = {
  full_name: 120,
  role_title: 120,
  years_experience: 60,
  niche: 120,
  offer_description: 2000,
  expertise_tags_max: 15,
  expertise_tag_len: 50,
  target_audience: 500,
  proof_points: 2000,
  portfolio_links_max: 3,
  portfolio_link_len: 500,
  language: 40,
  preferred_cta: 300,
  signature: 1000,
  claims_to_avoid: 1000,
};

export const PROFILE_FIELDS = [
  "full_name",
  "role_title",
  "years_experience",
  "niche",
  "offer_description",
  "expertise_tags",
  "target_audience",
  "proof_points",
  "portfolio_links",
  "tone",
  "language",
  "preferred_cta",
  "signature",
  "claims_to_avoid",
];

export const ALLOWED_SETTINGS_KEYS = [
  ...PROFILE_FIELDS,
  "persona",
  "persona_profile_hash",
  "schema_version",
];

/**
 * Detects legacy keys or older/missing schema_version in stored Redis settings.
 */
export function detectLegacySettings(saved) {
  if (!saved || typeof saved !== "object" || Array.isArray(saved)) {
    return { legacy_detected: false, legacy_keys: [] };
  }
  const allowed = new Set(ALLOWED_SETTINGS_KEYS);
  const extraKeys = Object.keys(saved).filter((k) => !allowed.has(k));
  const missingOrOldVersion = Number(saved.schema_version) !== SETTINGS_SCHEMA_VERSION;
  const legacyKeys = [...extraKeys];
  if (missingOrOldVersion && !legacyKeys.includes("schema_version")) {
    legacyKeys.push(
      saved.schema_version === undefined
        ? "missing_schema_version"
        : `schema_version:${String(saved.schema_version)}`
    );
  }
  return {
    legacy_detected: extraKeys.length > 0 || missingOrOldVersion,
    legacy_keys: legacyKeys,
  };
}
/**
 * Strips ASCII control characters while optionally preserving newlines/tabs for multiline fields.
 */
export function stripControlChars(value, { multiline = false } = {}) {
  const str = String(value ?? "");
  if (multiline) {
    return str.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "").trim();
  }
  return str.replace(/[\x00-\x1F\x7F]+/g, " ").trim();
}

export function isValidHttpUrl(value) {
  try {
    const parsed = new URL(String(value || "").trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function normalizeTagList(input) {
  const arr = Array.isArray(input)
    ? input
    : typeof input === "string"
    ? input.split(",")
    : [];
  const seen = new Set();
  const out = [];
  for (const raw of arr) {
    const clean = stripControlChars(raw).slice(0, PROFILE_LIMITS.expertise_tag_len);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= PROFILE_LIMITS.expertise_tags_max) break;
  }
  return out;
}

function normalizeLinkList(input) {
  const arr = Array.isArray(input)
    ? input
    : typeof input === "string" && input.trim()
    ? [input.trim()]
    : [];
  const seen = new Set();
  const out = [];
  for (const raw of arr) {
    const clean = stripControlChars(raw).slice(0, PROFILE_LIMITS.portfolio_link_len);
    if (!clean) continue;
    if (seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= PROFILE_LIMITS.portfolio_links_max) break;
  }
  return out;
}

/**
 * Normalizes a Sender Profile object strictly from current schema fields (never from Google account identity or legacy defaults).
 */
export function normalizeProfile(raw = {}) {
  const src = raw && typeof raw === "object" ? raw : {};

  const fullName = stripControlChars(src.full_name ?? "").slice(0, PROFILE_LIMITS.full_name);

  const roleTitle = stripControlChars(
    src.role_title ?? ""
  ).slice(0, PROFILE_LIMITS.role_title);

  const offerDesc = stripControlChars(
    src.offer_description ?? "",
    { multiline: true }
  ).slice(0, PROFILE_LIMITS.offer_description);

  const signature = stripControlChars(src.signature ?? "", { multiline: true }).slice(
    0,
    PROFILE_LIMITS.signature
  );

  const toneRaw = stripControlChars(src.tone ?? "friendly").toLowerCase();
  const tone = TONE_OPTIONS.includes(toneRaw) ? toneRaw : "friendly";

  const language =
    stripControlChars(src.language ?? "en").slice(0, PROFILE_LIMITS.language) || "en";

  return {
    full_name: fullName,
    role_title: roleTitle,
    years_experience: stripControlChars(src.years_experience ?? "").slice(
      0,
      PROFILE_LIMITS.years_experience
    ),
    niche: stripControlChars(src.niche ?? "").slice(0, PROFILE_LIMITS.niche),
    offer_description: offerDesc,
    expertise_tags: normalizeTagList(src.expertise_tags),
    target_audience: stripControlChars(src.target_audience ?? "", {
      multiline: true,
    }).slice(0, PROFILE_LIMITS.target_audience),
    proof_points: stripControlChars(src.proof_points ?? "", {
      multiline: true,
    }).slice(0, PROFILE_LIMITS.proof_points),
    portfolio_links: normalizeLinkList(src.portfolio_links),
    tone,
    language,
    preferred_cta: stripControlChars(src.preferred_cta ?? "").slice(
      0,
      PROFILE_LIMITS.preferred_cta
    ),
    signature,
    claims_to_avoid: stripControlChars(src.claims_to_avoid ?? "", {
      multiline: true,
    }).slice(0, PROFILE_LIMITS.claims_to_avoid),
  };
}

export function isProfileComplete(raw = {}) {
  const p = normalizeProfile(raw);
  return Boolean(p.full_name && p.role_title && p.offer_description);
}

/**
 * Validates raw profile input (enforcing required fields, limits, tag/link caps, and http/https URLs).
 */
export function validateProfile(raw = {}, { requireCore = true } = {}) {
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const errors = {};

  if (Array.isArray(src.expertise_tags) && src.expertise_tags.length > PROFILE_LIMITS.expertise_tags_max) {
    errors.expertise_tags = `Maximum ${PROFILE_LIMITS.expertise_tags_max} expertise tags allowed.`;
  }
  if (Array.isArray(src.portfolio_links) && src.portfolio_links.length > PROFILE_LIMITS.portfolio_links_max) {
    errors.portfolio_links = `Maximum ${PROFILE_LIMITS.portfolio_links_max} portfolio links allowed.`;
  }

  const normalized = normalizeProfile(src);

  if (requireCore) {
    if (!normalized.full_name) {
      errors.full_name = "Full name is required.";
    }
    if (!normalized.role_title) {
      errors.role_title = "Role / title is required.";
    }
    if (!normalized.offer_description) {
      errors.offer_description = "Offer description is required.";
    }
  }

  if (src.tone !== undefined && src.tone !== "" && !TONE_OPTIONS.includes(String(src.tone).trim().toLowerCase())) {
    errors.tone = `Tone must be one of: ${TONE_OPTIONS.join(", ")}.`;
  }

  for (const link of normalized.portfolio_links) {
    if (!isValidHttpUrl(link)) {
      errors.portfolio_links = `Invalid portfolio URL (must start with http:// or https://): ${link}`;
      break;
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    profile: normalized,
  };
}

/**
 * Deterministic canonical profile hash (browser & Node compatible) to detect profile edits.
 */
export async function computeProfileHash(profile) {
  const canonical = {};
  const norm = normalizeProfile(profile);
  for (const key of PROFILE_FIELDS) {
    canonical[key] = norm[key];
  }
  const text = JSON.stringify(canonical);

  if (typeof globalThis.crypto?.subtle?.digest === "function") {
    const bytes = new TextEncoder().encode(text);
    const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }

  const nodeCrypto = await import("crypto");
  return nodeCrypto.createHash("sha256").update(text, "utf8").digest("hex");
}

/**
 * Parses and validates an imported MailCompass sender profile JSON string.
 */
export function parseImportedProfileJson(rawText) {
  if (typeof rawText !== "string" || !rawText.trim()) {
    return { valid: false, error: "File is empty." };
  }
  if (new Blob([rawText]).size > MAX_IMPORT_FILE_BYTES) {
    return { valid: false, error: "Import file exceeds 200 KB limit." };
  }

  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { valid: false, error: "Malformed JSON file. Could not parse." };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { valid: false, error: "Invalid profile file structure." };
  }
  if (parsed.app !== "mailcompass" && parsed.app !== "leadmail") {
    return { valid: false, error: 'Invalid file: expected "app": "mailcompass".' };
  }
  if (parsed.type !== "sender_profile") {
    return { valid: false, error: 'Invalid file: expected "type": "sender_profile".' };
  }
  if (typeof parsed.schema_version !== "number" || parsed.schema_version !== PROFILE_SCHEMA_VERSION) {
    return {
      valid: false,
      error: `Unsupported schema_version (${String(parsed.schema_version)}). Supported version: ${PROFILE_SCHEMA_VERSION}.`,
    };
  }
  if (!parsed.profile || typeof parsed.profile !== "object" || Array.isArray(parsed.profile)) {
    return { valid: false, error: "Profile object is missing or invalid." };
  }

  // Drop unknown keys explicitly before validation
  const picked = {};
  for (const field of PROFILE_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(parsed.profile, field)) {
      picked[field] = parsed.profile[field];
    }
  }

  const { valid, errors, profile } = validateProfile(picked, { requireCore: true });
  if (!valid) {
    const firstErr = Object.values(errors)[0] || "Profile validation failed.";
    return { valid: false, error: firstErr, errors };
  }

  // Optional suppression_list
  let suppressionList = [];
  if (parsed.suppression_list !== undefined) {
    if (!Array.isArray(parsed.suppression_list)) {
      return { valid: false, error: "Invalid suppression_list: expected an array." };
    }
    const emailRe = /^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$/;
    const seen = new Set();
    for (const entry of parsed.suppression_list) {
      const emailStr = stripControlChars(
        typeof entry === "string" ? entry : entry?.email || ""
      ).toLowerCase();
      if (!emailStr) continue;
      if (!emailRe.test(emailStr)) {
        return { valid: false, error: `Invalid email in suppression_list: ${emailStr}` };
      }
      if (!seen.has(emailStr)) {
        seen.add(emailStr);
        suppressionList.push(emailStr);
      }
    }
  }

  return {
    valid: true,
    profile,
    suppressionList,
  };
}
