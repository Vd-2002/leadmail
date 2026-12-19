import { Redis } from "@upstash/redis";

let cachedClient = null;
let overrideClient = null;

export function setRedisClientForTest(client) {
  overrideClient = client;
}

export function getOverrideRedis() {
  return overrideClient;
}

export function getRedis() {
  if (overrideClient) return overrideClient;
  if (cachedClient) return cachedClient;

  const url = (process.env.UPSTASH_REDIS_REST_URL || "").trim();
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || "").trim();
  if (!url || !token) {
    throw new Error(
      "Upstash Redis is not configured. Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN."
    );
  }
  cachedClient = new Redis({ url, token });
  return cachedClient;
}

export const keys = {
  oauthState: (stateHash) => `leadmail:oauth_state:${stateHash}`,
  session: (sid) => `leadmail:session:${sid}`,
  user: (sub) => `leadmail:user:${sub}`,
  gmail: (sub) => `leadmail:gmail:${sub}`,
  settings: (sub) => `leadmail:settings:${sub}`,
  dailyCount: (sub, dateStr) => `leadmail:daily:${sub}:${dateStr}`,
  minuteRate: (sub, minuteKey) => `leadmail:ratelimit:${sub}:${minuteKey}`,
  suppressed: (sub) => `leadmail:suppressed:${sub}`,
  unsubToken: (tokenHash) => `leadmail:unsub_token:${tokenHash}`,
  campaign: (sub, campaignId) => `leadmail:campaign:${sub}:${campaignId}`,
  campaignItems: (sub, campaignId) => `leadmail:campaign_items:${sub}:${campaignId}`,
  campaignsIndex: (sub) => `leadmail:campaigns_index:${sub}`,
  sendDedupe: (sub, dedupeHash) => `leadmail:send_dedupe:${sub}:${dedupeHash}`,
};
