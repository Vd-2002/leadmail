import assert from "node:assert/strict";
import { register } from "node:module";

// Map Next extensionless imports when executing App Router route handlers directly in Node ESM.
register(
  `data:text/javascript,${encodeURIComponent(`
    export async function resolve(specifier, context, nextResolve) {
      if (specifier === "next/server") return nextResolve("next/server.js", context);
      if (specifier.startsWith(".") && !specifier.endsWith(".js") && !specifier.endsWith(".mjs") && !specifier.endsWith(".json")) {
        try {
          return await nextResolve(specifier + ".js", context);
        } catch {}
      }
      return nextResolve(specifier, context);
    }
  `)}`
);

process.env.SESSION_SECRET = "0123456789abcdef0123456789abcdef";
process.env.TOKEN_ENCRYPTION_KEY =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
process.env.VERCEL_GIT_COMMIT_SHA = "abc1234deadbeef";

const {
  ALLOWED_SETTINGS_KEYS,
  CACHE_VERSION,
  SETTINGS_SCHEMA_VERSION,
  computeProfileHash,
  normalizeProfile,
  parseImportedProfileJson,
} = await import("../lib/profile.js");
const { setRedisClientForTest, keys } = await import("../lib/redis.js");
const { createUserSession, SESSION_COOKIE_NAME } = await import("../lib/session.js");
const settingsRoute = await import("../app/api/settings/route.js");
const versionRoute = await import("../app/api/version/route.js");

class MockRedis {
  constructor() {
    this.kv = new Map();
  }
  async get(k) {
    return this.kv.has(k) ? JSON.parse(JSON.stringify(this.kv.get(k))) : null;
  }
  async set(k, v) {
    this.kv.set(k, JSON.parse(JSON.stringify(v)));
    return "OK";
  }
  async del(k) {
    this.kv.delete(k);
    return 1;
  }
}

const mock = new MockRedis();
setRedisClientForTest(mock);

const sub = "user-sub-test";
const { cookieValue, csrfToken } = await createUserSession({
  sub,
  email: "user@example.com",
  name: "Google Account Display Name",
});

function makeReq(url, { method = "GET", headers = {}, body = null } = {}) {
  const req = new Request(url, {
    method,
    headers: { host: "localhost", origin: "http://localhost", ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  req.cookies = {
    get(name) {
      return name === SESSION_COOKIE_NAME ? { value: cookieValue } : undefined;
    },
  };
  req.nextUrl = new URL(url);
  return req;
}

// 1. Version endpoint
{
  const res = await versionRoute.GET();
  assert.equal(res.status, 200);
  const v = await res.json();
  assert.equal(v.service, "frontend");
  assert.equal(v.git_sha, "abc1234");
  assert.equal(v.cache_version, CACHE_VERSION);
  assert.equal(v.schema_version, SETTINGS_SCHEMA_VERSION);
}

// 2. Legacy keys in Redis are detected, ignored, and NEVER fall back to Google name or legacy company
{
  await mock.set(keys.settings(sub), {
    sender_name: "Legacy Name",
    sender_company: "Old Agency Co",
    sender_tagline: "Old Tagline",
    sender_services: "Web Development, CRM/ERP Systems",
    persona: { positioning: "Old Agency Positioning" },
  });

  const getRes = await settingsRoute.GET(makeReq("http://localhost/api/settings"));
  assert.equal(getRes.status, 200);
  const body = await getRes.json();
  assert.equal(body.legacy_detected, true);
  assert.ok(body.legacy_keys.includes("sender_company"));
  assert.ok(body.legacy_keys.includes("sender_services"));
  assert.equal(body.full_name, ""); // Must NOT use Google name OR sender_name!
  assert.equal(body.role_title, "");
  assert.equal(body.offer_description, "");
  assert.equal(body.persona, null);
}

// 3. Save a new profile -> Redis contains ONLY allowlisted schema keys (full replace, no leftover legacy keys)
{
  const kinjal = {
    full_name: "Kinjal Pambhar",
    role_title: "Business Growth Consultant & Strategic Advisor",
    years_experience: "10",
    niche: "Sales & Business Development",
    offer_description:
      "sales process optimization, pipeline development, conversion improvement; GTM positioning",
    expertise_tags: [],
    target_audience: "SaaS founders, IT services companies",
    proof_points: "",
    portfolio_links: [],
    tone: "formal",
    language: "en",
    preferred_cta: "a meeting or call to discuss the issues and connect on a solution",
    signature:
      "Best regards,\nKinjal Pambhar\nBusiness Growth Consultant & Strategic Advisor\nLinkedIn: https://www.linkedin.com/in/kinjalpambhar/",
    claims_to_avoid: "",
  };
  const h = await computeProfileHash(normalizeProfile(kinjal));

  const postRes = await settingsRoute.POST(
    makeReq("http://localhost/api/settings", {
      method: "POST",
      headers: { "x-csrf-token": csrfToken, "content-type": "application/json" },
      body: {
        ...kinjal,
        sender_company: "ShouldBeDropped",
        extra_legacy_key: "drop_me",
        persona_profile_hash: h,
        persona: { niche_category: "Sales & Business Development", positioning: "Growth advisor" },
      },
    })
  );
  assert.equal(postRes.status, 200);
  const savedResp = await postRes.json();
  assert.equal(savedResp.legacy_detected, false);
  assert.equal(savedResp.full_name, "Kinjal Pambhar");

  const rawStored = await mock.get(keys.settings(sub));
  assert.deepEqual(Object.keys(rawStored).sort(), [...ALLOWED_SETTINGS_KEYS].sort());
  assert.equal("sender_company" in rawStored, false);
  assert.equal("sender_services" in rawStored, false);
  assert.equal("extra_legacy_key" in rawStored, false);
  assert.equal(rawStored.schema_version, SETTINGS_SCHEMA_VERSION);
}

// 4. Import a profile JSON -> stored object in Redis equals imported validated profile exactly, no leftover keys
{
  const importedJson = JSON.stringify({
    app: "leadmail",
    type: "sender_profile",
    schema_version: 1,
    exported_at: new Date().toISOString(),
    profile: {
      full_name: "Maya Lin",
      role_title: "Product Designer",
      offer_description: "Onboarding UX redesigns for SaaS products.",
      tone: "friendly",
      language: "en",
      signature: "Maya Lin\nProduct Designer",
    },
  });
  const parsed = parseImportedProfileJson(importedJson);
  assert.equal(parsed.valid, true, parsed.error);

  const importSave = await settingsRoute.POST(
    makeReq("http://localhost/api/settings", {
      method: "POST",
      headers: { "x-csrf-token": csrfToken, "content-type": "application/json" },
      body: parsed.profile,
    })
  );
  assert.equal(importSave.status, 200);
  const rawAfterImport = await mock.get(keys.settings(sub));
  assert.deepEqual(normalizeProfile(rawAfterImport), parsed.profile);
  assert.equal(rawAfterImport.years_experience, ""); // Old Kinjal value ("10") must be gone!
  assert.equal(rawAfterImport.persona, null);
}

// 5. Reset all settings deletes leadmail:settings:{sub}
{
  const delRes = await settingsRoute.DELETE(
    makeReq("http://localhost/api/settings", {
      method: "DELETE",
      headers: { "x-csrf-token": csrfToken },
    })
  );
  assert.equal(delRes.status, 200);
  assert.equal(await mock.get(keys.settings(sub)), null);
}

console.log("Settings storage & version tests passed.");
