const { execSync } = require("child_process");

const backendUrl = (
  process.env.BACKEND_URL || "https://leadmail-backend.onrender.com"
).replace(/\/$/, "");

function resolveGitSha() {
  if (process.env.VERCEL_GIT_COMMIT_SHA) {
    return process.env.VERCEL_GIT_COMMIT_SHA.slice(0, 7);
  }
  try {
    return execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim();
  } catch {
    return "unknown";
  }
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  env: {
    NEXT_PUBLIC_GIT_SHA: resolveGitSha(),
  },
  async rewrites() {
    return {
      afterFiles: [
        {
          source: "/api/upload",
          destination: `${backendUrl}/api/upload`,
        },
        {
          source: "/api/generate",
          destination: `${backendUrl}/api/generate`,
        },
        {
          source: "/api/generate-reply",
          destination: `${backendUrl}/api/generate-reply`,
        },
        {
          source: "/api/generate-followup",
          destination: `${backendUrl}/api/generate-followup`,
        },
        {
          source: "/api/persona",
          destination: `${backendUrl}/api/persona`,
        },
        {
          source: "/api/backend-version",
          destination: `${backendUrl}/api/version`,
        },
      ],
    };
  },
};

module.exports = nextConfig;
